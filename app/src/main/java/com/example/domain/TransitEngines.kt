package com.example.domain

import com.example.data.BilingualNavInstruction
import com.example.data.GeoPoint
import com.example.data.MultiStopJourneyPlan
import com.example.data.MultiStopLegSegment
import com.example.data.SavedPlace
import com.example.data.Stop
import com.example.data.TransitRoute
import com.example.data.TripLeg
import com.example.data.TripPlan
import com.example.data.UserPreferences
import java.util.PriorityQueue
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

object GeoMath {
    private const val EARTH_RADIUS_KM = 6371.0088

    fun haversineKm(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
        val dLat = (lat2 - lat1) * PI / 180.0
        val dLng = (lng2 - lng1) * PI / 180.0
        val a = sin(dLat / 2.0) * sin(dLat / 2.0) +
            cos(lat1 * PI / 180.0) * cos(lat2 * PI / 180.0) *
            sin(dLng / 2.0) * sin(dLng / 2.0)
        return 2.0 * EARTH_RADIUS_KM * asin(min(1.0, sqrt(a)))
    }

    fun roadApproxKm(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
        return haversineKm(lat1, lng1, lat2, lng2) * 1.25
    }

    fun formatMinutes(minutes: Double): String {
        val rounded = max(1, minutes.roundToInt())
        if (rounded < 60) return "$rounded min"
        val h = rounded / 60
        val m = rounded % 60
        return if (m > 0) "${h}h ${m}m" else "${h}h"
    }

    fun formatPeso(amount: Double): String = "₱%.2f".format(amount)

    /**
     * Applies only the statutory 20% Philippine Student/Senior/PWD discount
     * to a real documented observed fare. Returns null when no observed fare exists.
     */
    fun applyObservedFare(fareRegular: Double?, fareType: String): Double? {
        if (fareRegular == null) return null
        return if (fareType == "discounted") {
            round(fareRegular * 0.8 * 4.0) / 4.0
        } else {
            fareRegular
        }
    }

    fun formatPlanFare(plan: TripPlan): String = when {
        !plan.hasUnverifiedFare && plan.totalFare != null -> formatPeso(plan.totalFare)
        plan.hasUnverifiedFare && plan.observedFareSubtotal > 0.0 ->
            "${formatPeso(plan.observedFareSubtotal)} + ask driver"
        else -> "Ask driver"
    }

    fun formatSavedTripFare(observedFare: Double?, hasUnverifiedFare: Boolean): String = when {
        !hasUnverifiedFare && observedFare != null -> formatPeso(observedFare)
        else -> "Ask driver"
    }
}

data class PlanResult(
    val plan: TripPlan? = null,
    val message: String? = null
)

data class TripPlanOption(
    val tag: String,
    val filTag: String,
    val plan: TripPlan,
    val isDirect: Boolean = plan.transfers == 0,
    val recommendationReasonEn: String = "",
    val recommendationReasonFil: String = ""
)

object TripPlannerEngine {
    private const val WALK_SPEED_KMH = 4.6
    private const val JEEP_SPEED_KMH = 17.0
    private const val TRICYCLE_SPEED_KMH = 14.0
    private const val BOARD_WAIT_MIN = 3.0
    private const val TRANSFER_WAIT_MIN = 9.0
    private const val MAX_WALK_KM = 2.8
    private const val TRANSFER_WALK_KM = 0.5

    private data class DirectedRoute(
        val directedId: String,
        val baseRoute: TransitRoute,
        val stops: List<Stop>
    )

    private data class RideEdge(
        val toStopId: String,
        val directedRouteId: String,
        val baseRoute: TransitRoute,
        val km: Double,
        val minutes: Double
    )

    private data class WalkEdge(
        val toStopId: String,
        val km: Double,
        val minutes: Double
    )

    private data class PrevStep(
        val prevKey: String,
        val stopId: String,
        val directedRouteId: String,
        val rideEdge: RideEdge? = null,
        val fromStopId: String? = null,
        val walkFromStopId: String? = null
    )

    private data class QueueNode(val cost: Double, val key: String) : Comparable<QueueNode> {
        override fun compareTo(other: QueueNode): Int = cost.compareTo(other.cost)
    }

    private fun speedForMode(mode: String): Double = when (mode.lowercase()) {
        "tricycle" -> TRICYCLE_SPEED_KMH
        else -> JEEP_SPEED_KMH
    }

    fun nearestStops(point: GeoPoint, stops: List<Stop>, limit: Int = 6): List<Pair<Stop, Double>> {
        return stops
            .map { stop -> stop to GeoMath.roadApproxKm(point.lat, point.lng, stop.lat, stop.lng) }
            .sortedBy { it.second }
            .take(limit)
    }

    fun planTripOptions(
        from: GeoPoint,
        to: GeoPoint,
        routes: List<TransitRoute>,
        stops: List<Stop>,
        fareType: String = "regular",
        prefs: UserPreferences = UserPreferences()
    ): Pair<List<TripPlanOption>, String?> {
        val walkCap = prefs.maxWalkKm.coerceIn(0.8, 3.5)
        val effectiveWalkCap = max(walkCap, MAX_WALK_KM)
        val fastest = planTrip(from, to, routes, stops, fareType, maxWalkKm = effectiveWalkCap)
        val primary = fastest.plan ?: return emptyList<TripPlanOption>() to fastest.message

        val results = mutableListOf<TripPlanOption>()
        val seenKeys = mutableSetOf<String>()

        fun sig(p: TripPlan): String =
            p.legs.joinToString("|") { "${it.type}:${it.routeId ?: ""}:${it.fromName}->${it.toName}" }

        fun addIfUnique(tagEn: String, tagFil: String, reasonEn: String, reasonFil: String, plan: TripPlan) {
            if (seenKeys.add(sig(plan))) {
                results += TripPlanOption(
                    tag = tagEn,
                    filTag = tagFil,
                    plan = plan,
                    isDirect = plan.transfers == 0,
                    recommendationReasonEn = reasonEn,
                    recommendationReasonFil = reasonFil
                )
            }
        }

        addIfUnique(
            tagEn = if (primary.transfers == 0) "Fastest · Direct" else "Fastest",
            tagFil = if (primary.transfers == 0) "Pinakamabilis · Diretso" else "Pinakamabilis",
            reasonEn = "Shortest estimated road & transfer time using verified Marinduque corridors.",
            reasonFil = "Pinakamabilis na tinatayang biyahe gamit ang beripikadong ruta sa Marinduque.",
            plan = primary
        )

        // Option 2: Preferred transport mode (Jeepney, Tricycle, or Ferry ONLY — never fabricated)
        if (prefs.preferredMode in setOf("jeepney", "tricycle", "ferry")) {
            val modeFiltered = routes.filter { it.mode.equals(prefs.preferredMode, ignoreCase = true) }
            if (modeFiltered.isNotEmpty()) {
                val modeRes = planTrip(from, to, modeFiltered, stops, fareType, maxWalkKm = effectiveWalkCap)
                modeRes.plan?.let { alt ->
                    val modeLabel = prefs.preferredMode.replaceFirstChar { it.uppercase() }
                    addIfUnique(
                        tagEn = "$modeLabel preferred",
                        tagFil = "Paboritong $modeLabel",
                        reasonEn = "Matches your preferred $modeLabel transport mode.",
                        reasonFil = "Tugma sa napili mong $modeLabel na sakayan.",
                        plan = alt
                    )
                }
            }
        }

        // Option 3: Fewer transfers (heavier transfer penalty, favors direct routes)
        val fewerTransferRes = planTrip(
            from, to, routes, stops, fareType,
            transferWaitMin = 35.0,
            maxWalkKm = effectiveWalkCap
        )
        fewerTransferRes.plan?.let { alt ->
            addIfUnique(
                tagEn = if (alt.transfers == 0) "Direct route" else "Fewest transfers",
                tagFil = if (alt.transfers == 0) "Diretsong ruta" else "Pinakakaunting lipat",
                reasonEn = if (alt.transfers == 0) "Single verified ride with zero transfers." else "Reduces transfers between stops.",
                reasonFil = if (alt.transfers == 0) "Isang sakay lamang na walang lipat." else "Binabawasan ang paglipat ng sakayan.",
                plan = alt
            )
        }

        // Option 4: Shortest walking connection
        val leastWalkRes = planTrip(
            from, to, routes, stops, fareType,
            walkMultiplier = 3.6,
            maxWalkKm = walkCap
        )
        leastWalkRes.plan?.let { alt ->
            addIfUnique(
                tagEn = "Shortest walk",
                tagFil = "Pinakamaikling lakad",
                reasonEn = "Minimizes walking distance to boarding and drop-off stops.",
                reasonFil = "Pinapaliit ang lalakarin papunta sa sakayan at babaan.",
                plan = alt
            )
        }

        // Option 5: Lowest verified fare (ONLY from routes with real driver-published/verified fares)
        val verifiedFareRoutes = routes.filter { it.fareRegular != null && it.fareRegular > 0.0 }
        if (verifiedFareRoutes.isNotEmpty()) {
            val verifiedRes = planTrip(
                from, to, verifiedFareRoutes, stops, fareType,
                maxWalkKm = effectiveWalkCap
            )
            verifiedRes.plan?.let { candidate ->
                if (!candidate.hasUnverifiedFare && candidate.totalFare != null) {
                    addIfUnique(
                        tagEn = "Lowest verified fare",
                        tagFil = "Pinakamurang beripikadong pamasahe",
                        reasonEn = "Uses only routes with documented fares (${GeoMath.formatPeso(candidate.totalFare)}).",
                        reasonFil = "Gumagamit ng mga rutang may dokumentadong pamasahe (${GeoMath.formatPeso(candidate.totalFare)}).",
                        plan = candidate
                    )
                }
            }
        }

        // Option 6: Alternate corridor if fewer than 3 options found
        val primaryRouteId = primary.legs.firstOrNull { it.type == "ride" }?.routeId
        if (primaryRouteId != null && results.size < 3) {
            val altRoutes = routes.filter { it.id != primaryRouteId }
            val altRes = planTrip(from, to, altRoutes, stops, fareType, maxWalkKm = effectiveWalkCap)
            altRes.plan?.let { alt ->
                if (alt.totalMinutes <= primary.totalMinutes * 1.9) {
                    addIfUnique(
                        tagEn = "Alternate corridor",
                        tagFil = "Alternatibong ruta",
                        reasonEn = "Secondary verified corridor across Marinduque.",
                        reasonFil = "Alternatibong beripikadong daan sa Marinduque.",
                        plan = alt
                    )
                }
            }
        }

        // Promote lowest verified fare badge cleanly if any existing option has a real verified fare
        val cheapestVerified = results
            .filter { !it.plan.hasUnverifiedFare && it.plan.totalFare != null }
            .minByOrNull { it.plan.totalFare ?: Double.MAX_VALUE }

        // Sort strictly according to commuter route preference without hiding alternatives
        val ordered = when (prefs.routePreference) {
            "cheapest" -> results.sortedWith(
                compareBy<TripPlanOption> { it.plan.hasUnverifiedFare || it.plan.totalFare == null }
                    .thenBy { it.plan.totalFare ?: Double.MAX_VALUE }
                    .thenBy { it.plan.totalMinutes }
            )
            "fewer_transfers" -> results.sortedWith(
                compareBy<TripPlanOption> { it.plan.transfers }
                    .thenBy { it.plan.totalMinutes }
            )
            "least_walking" -> results.sortedWith(
                compareBy<TripPlanOption> { it.plan.walkDistanceKm }
                    .thenBy { it.plan.totalMinutes }
            )
            else -> results.sortedBy { it.plan.totalMinutes }
        }.map { opt ->
            if (cheapestVerified != null && opt === cheapestVerified && !opt.tag.contains("fare", ignoreCase = true) && results.size > 1) {
                opt.copy(
                    tag = "${opt.tag} · Lowest fare",
                    filTag = "${opt.filTag} · Pinakamura"
                )
            } else opt
        }

        return ordered to null
    }

    /**
     * Phase 5 Module B: Multi-Stop Journey Planner.
     * Plans sequential legs across origin, intermediate stops, and final destination using verified transit data.
     * Never invents unverified public transit connections: unconnected legs are flagged honestly.
     */
    fun planMultiStopJourney(
        waypoints: List<GeoPoint>,
        routes: List<TransitRoute>,
        stops: List<Stop>,
        prefs: UserPreferences = UserPreferences()
    ): MultiStopJourneyPlan {
        if (waypoints.size < 2) return MultiStopJourneyPlan(waypoints = waypoints)

        val segments = mutableListOf<MultiStopLegSegment>()
        var totalMin = 0.0
        var totalKm = 0.0
        var totalWalk = 0.0
        var totalTransfers = 0
        var fareSubtotal = 0.0
        var anyUnverified = false
        var anyUnconnected = false
        val combinedGeom = mutableListOf<List<Double>>()

        for (i in 0 until waypoints.size - 1) {
            val from = waypoints[i]
            val to = waypoints[i + 1]
            val (options, errorMsg) = planTripOptions(
                from = from,
                to = to,
                routes = routes,
                stops = stops,
                fareType = prefs.fareType,
                prefs = prefs
            )
            val chosen = options.firstOrNull()?.plan
            if (chosen != null) {
                segments += MultiStopLegSegment(
                    index = i,
                    from = from,
                    to = to,
                    plan = chosen,
                    isConnected = true
                )
                totalMin += chosen.totalMinutes
                totalKm += chosen.totalDistanceKm
                totalWalk += chosen.walkDistanceKm
                totalTransfers += chosen.transfers
                if (chosen.totalFare != null && !chosen.hasUnverifiedFare) {
                    fareSubtotal += chosen.totalFare
                } else {
                    fareSubtotal += chosen.observedFareSubtotal
                    anyUnverified = true
                }
                combinedGeom.addAll(chosen.geometry)
            } else {
                anyUnconnected = true
                anyUnverified = true
                segments += MultiStopLegSegment(
                    index = i,
                    from = from,
                    to = to,
                    plan = null,
                    isConnected = false,
                    unavailableReason = errorMsg ?: "No verified public transit connection on file for this segment."
                )
            }
        }

        return MultiStopJourneyPlan(
            waypoints = waypoints,
            segments = segments,
            totalMinutes = totalMin,
            totalDistanceKm = totalKm,
            totalWalkKm = totalWalk,
            totalTransfers = totalTransfers,
            verifiedFareSubtotal = fareSubtotal,
            hasUnverifiedFare = anyUnverified,
            hasUnconnectedSegment = anyUnconnected,
            combinedGeometry = combinedGeom
        )
    }

    /**
     * Phase 5 Module C: Clear Bilingual (English & Filipino) Navigation Step Instructions.
     * Explicitly separates Road/Walk steps from Public Transport (Jeepney/Tricycle/Ferry) instructions
     * without making false claims about voice turn-by-turn guidance.
     */
    fun buildBilingualInstruction(
        leg: TripLeg,
        legIndex: Int,
        totalLegs: Int,
        hasNextRide: Boolean
    ): BilingualNavInstruction {
        val isLast = legIndex == totalLegs - 1
        return if (leg.type == "walk") {
            val meters = (leg.distanceKm * 1000.0).roundToInt().coerceAtLeast(10)
            val minLabel = GeoMath.formatMinutes(leg.minutes)
            if (isLast) {
                BilingualNavInstruction(
                    titleEn = "Walk $meters m to final destination: ${leg.toName}",
                    titleFil = "Maglakad ng $meters m papunta sa destinasyon: ${leg.toName}",
                    detailEn = "Approx. $minLabel on foot from drop-off point (${leg.fromName}).",
                    detailFil = "Tinatayang $minLabel na lakad mula sa babaan (${leg.fromName}).",
                    categoryBadgeEn = "Road / Walking Leg",
                    categoryBadgeFil = "Lakad / Kalsada",
                    instructionType = "walk_road"
                )
            } else {
                BilingualNavInstruction(
                    titleEn = "Walk $meters m to boarding stop: ${leg.toName}",
                    titleFil = "Maglakad ng $meters m papunta sa sakayan: ${leg.toName}",
                    detailEn = "Start from ${leg.fromName} (~$minLabel walk to catch your ride).",
                    detailFil = "Magsimula sa ${leg.fromName} (~$minLabel lakad patungong sakayan).",
                    categoryBadgeEn = "Road / Walking Leg",
                    categoryBadgeFil = "Lakad / Kalsada",
                    instructionType = "walk_road"
                )
            }
        } else {
            val modeEn = when (leg.mode?.lowercase()) {
                "tricycle" -> "Tricycle"
                "ferry" -> "Ferry"
                else -> "Jeepney"
            }
            val modeFil = when (leg.mode?.lowercase()) {
                "tricycle" -> "Traysikel"
                "ferry" -> "Ferry / Barko"
                else -> "Jeepney"
            }
            val code = leg.routeCode ?: modeEn.uppercase()
            val fareEn = leg.fare?.let { "Verified fare: ${GeoMath.formatPeso(it)}" } ?: "Fare: Ask driver / operator"
            val fareFil = leg.fare?.let { "Beripikadong pamasahe: ${GeoMath.formatPeso(it)}" } ?: "Pamasahe: Magtanong sa drayber"
            val dropEn = if (hasNextRide) "Drop off & transfer at ${leg.toName}" else "Drop off at ${leg.toName}"
            val dropFil = if (hasNextRide) "Bumaba at lumipat sa ${leg.toName}" else "Bumaba sa ${leg.toName}"
            BilingualNavInstruction(
                titleEn = "Board $modeEn ($code) at ${leg.fromName}",
                titleFil = "Sumakay ng $modeFil ($code) sa ${leg.fromName}",
                detailEn = "$dropEn · %.1f km · %s · %s".format(
                    leg.distanceKm,
                    GeoMath.formatMinutes(leg.minutes),
                    fareEn
                ),
                detailFil = "$dropFil · %.1f km · %s · %s".format(
                    leg.distanceKm,
                    GeoMath.formatMinutes(leg.minutes),
                    fareFil
                ),
                categoryBadgeEn = "Public Transport · $modeEn",
                categoryBadgeFil = "Pampublikong Sakayan · $modeFil",
                instructionType = "public_transit"
            )
        }
    }

    fun formatShareableTripSteps(plan: TripPlan, isFil: Boolean = false): String {
        val header = if (isFil) {
            "MoryonGo · Paano pumunta sa ${plan.toName} mula ${plan.fromName}"
        } else {
            "MoryonGo · Jeepney directions from ${plan.fromName} to ${plan.toName}"
        }
        val summary = "${GeoMath.formatMinutes(plan.totalMinutes)} · %.1f km · %s".format(
            plan.totalDistanceKm,
            GeoMath.formatPlanFare(plan)
        )
        val steps = plan.legs.mapIndexed { idx, leg ->
            if (leg.type == "walk") {
                "${idx + 1}. Walk ${(leg.distanceKm * 1000).roundToInt()}m to ${leg.toName}"
            } else {
                val farePart = leg.fare?.let { " (${GeoMath.formatPeso(it)})" } ?: " (Ask driver)"
                "${idx + 1}. Ride ${leg.routeCode ?: "Jeepney"} ${leg.routeName ?: ""}: ${leg.fromName} → ${leg.toName}$farePart"
            }
        }.joinToString("\n")
        return "$header\n$summary\n\n$steps"
    }

    fun planTrip(
        from: GeoPoint,
        to: GeoPoint,
        routes: List<TransitRoute>,
        stops: List<Stop>,
        fareType: String = "regular",
        transferWaitMin: Double = TRANSFER_WAIT_MIN,
        walkMultiplier: Double = 1.0,
        maxWalkKm: Double = MAX_WALK_KM
    ): PlanResult {
        val stopMap = stops.associateBy { it.id }
        val directedRoutes = mutableListOf<DirectedRoute>()
        for (route in routes) {
            if (route.status == "pending") continue
            val rStops = route.stopIds.mapNotNull { stopMap[it] }
            if (rStops.size < 2) continue
            directedRoutes += DirectedRoute(route.id, route, rStops)
            directedRoutes += DirectedRoute("${route.id}#rev", route, rStops.reversed())
        }

        if (directedRoutes.isEmpty()) {
            return PlanResult(null, "No published routes are available right now.")
        }

        val rideAdj = mutableMapOf<String, MutableList<RideEdge>>()
        val stopRoutes = mutableMapOf<String, MutableSet<String>>()
        val directedMap = directedRoutes.associateBy { it.directedId }

        for (dr in directedRoutes) {
            for (i in 0 until dr.stops.size - 1) {
                val a = dr.stops[i]
                val b = dr.stops[i + 1]
                val segKm = GeoMath.haversineKm(a.lat, a.lng, b.lat, b.lng) * 1.15
                val segMin = (segKm / speedForMode(dr.baseRoute.mode)) * 60.0 + if (i == 0) 4.5 else 0.25
                rideAdj.getOrPut(a.id) { mutableListOf() }.add(
                    RideEdge(b.id, dr.directedId, dr.baseRoute, segKm, segMin)
                )
                stopRoutes.getOrPut(a.id) { mutableSetOf() }.add(dr.directedId)
                stopRoutes.getOrPut(b.id) { mutableSetOf() }.add(dr.directedId)
            }
        }

        val walkAdj = mutableMapOf<String, MutableList<WalkEdge>>()
        for (a in stops) {
            for (b in stops) {
                if (a.id == b.id) continue
                val d = GeoMath.roadApproxKm(a.lat, a.lng, b.lat, b.lng)
                if (d <= TRANSFER_WALK_KM) {
                    walkAdj.getOrPut(a.id) { mutableListOf() }.add(
                        WalkEdge(b.id, d, (d / WALK_SPEED_KMH) * 60.0)
                    )
                }
            }
        }

        val networkStops = stops.filter { stopRoutes.containsKey(it.id) }
        val startCandidates = nearestStops(from, networkStops, 8).filter { it.second <= maxWalkKm }
        val endCandidates = nearestStops(to, networkStops, 8).filter { it.second <= maxWalkKm }

        if (startCandidates.isEmpty()) {
            val closest = nearestStops(from, networkStops, 1).firstOrNull()
            val msg = if (closest != null) {
                "Your starting point is %.1f km from the nearest jeepney stop (%s). Try picking a town center or port."
                    .format(closest.second, closest.first.name)
            } else {
                "No nearby jeepney stops found near your starting point."
            }
            return PlanResult(null, msg)
        }
        if (endCandidates.isEmpty()) {
            val closest = nearestStops(to, networkStops, 1).firstOrNull()
            val msg = if (closest != null) {
                "Your destination is %.1f km from the nearest jeepney stop (%s). You can ride to %s and take a tricycle for the last leg."
                    .format(closest.second, closest.first.name, closest.first.name)
            } else {
                "No nearby jeepney stops found near your destination."
            }
            return PlanResult(null, msg)
        }

        val endLookup = endCandidates.associate { it.first.id to it.second }
        val dist = mutableMapOf<String, Double>()
        val prev = mutableMapOf<String, PrevStep?>()
        val pq = PriorityQueue<QueueNode>()

        for ((stop, km) in startCandidates) {
            val cost = (km / WALK_SPEED_KMH) * 60.0
            val key = "${stop.id}|start"
            if (cost < (dist[key] ?: Double.POSITIVE_INFINITY)) {
                dist[key] = cost
                prev[key] = null
                pq.add(QueueNode(cost, key))
            }
        }

        var bestEndKey: String? = null
        var bestTotalCost = Double.POSITIVE_INFINITY

        while (pq.isNotEmpty()) {
            val cur = pq.poll() ?: break
            if (cur.cost > (dist[cur.key] ?: Double.POSITIVE_INFINITY) + 1e-9) continue
            val parts = cur.key.split("|")
            val stopId = parts[0]
            val curRoute = parts[1]

            val endWalkKm = endLookup[stopId]
            if (endWalkKm != null) {
                val total = cur.cost + (endWalkKm / WALK_SPEED_KMH) * 60.0
                if (total < bestTotalCost) {
                    bestTotalCost = total
                    bestEndKey = cur.key
                }
            }

            for (edge in rideAdj[stopId].orEmpty()) {
                if (curRoute != "start" && curRoute != "walk" && edge.directedRouteId != curRoute) continue
                val nextKey = "${edge.toStopId}|${edge.directedRouteId}"
                val nextCost = cur.cost + edge.minutes
                if (nextCost < (dist[nextKey] ?: Double.POSITIVE_INFINITY)) {
                    dist[nextKey] = nextCost
                    prev[nextKey] = PrevStep(
                        prevKey = cur.key,
                        stopId = edge.toStopId,
                        directedRouteId = edge.directedRouteId,
                        rideEdge = edge,
                        fromStopId = stopId
                    )
                    pq.add(QueueNode(nextCost, nextKey))
                }
            }

            for (rId in stopRoutes[stopId].orEmpty()) {
                if (rId == curRoute) continue
                val penalty = if (curRoute == "start" || curRoute == "walk") BOARD_WAIT_MIN else transferWaitMin
                val nextKey = "$stopId|$rId"
                val nextCost = cur.cost + penalty
                if (nextCost < (dist[nextKey] ?: Double.POSITIVE_INFINITY)) {
                    dist[nextKey] = nextCost
                    prev[nextKey] = PrevStep(
                        prevKey = cur.key,
                        stopId = stopId,
                        directedRouteId = rId
                    )
                    pq.add(QueueNode(nextCost, nextKey))
                }
            }

            for (w in walkAdj[stopId].orEmpty()) {
                val nextKey = "${w.toStopId}|walk"
                val nextCost = cur.cost + w.minutes * walkMultiplier
                if (nextCost < (dist[nextKey] ?: Double.POSITIVE_INFINITY)) {
                    dist[nextKey] = nextCost
                    prev[nextKey] = PrevStep(
                        prevKey = cur.key,
                        stopId = w.toStopId,
                        directedRouteId = "walk",
                        walkFromStopId = stopId
                    )
                    pq.add(QueueNode(nextCost, nextKey))
                }
            }
        }

        if (bestEndKey == null) {
            return PlanResult(
                null,
                "No connected jeepney route was found for that trip. Try Boac, Balanacan Port, Gasan, Santa Cruz, Buenavista, or Torrijos."
            )
        }

        val steps = mutableListOf<PrevStep>()
        var cursor: String? = bestEndKey
        var startKey: String? = null
        while (cursor != null) {
            val step = prev[cursor]
            if (step == null) {
                startKey = cursor
                break
            }
            steps += step
            cursor = step.prevKey
        }
        steps.reverse()

        val legs = mutableListOf<TripLeg>()
        val geometry = mutableListOf<List<Double>>()
        geometry += listOf(from.lng, from.lat)

        val firstStopId = startKey?.substringBefore("|")
        val firstStop = firstStopId?.let { stopMap[it] }
        if (firstStop != null) {
            val walkKm = GeoMath.roadApproxKm(from.lat, from.lng, firstStop.lat, firstStop.lng)
            if (walkKm > 0.03) {
                legs += TripLeg(
                    type = "walk",
                    fromName = from.name.ifBlank { "Starting point" },
                    fromLat = from.lat,
                    fromLng = from.lng,
                    toName = firstStop.name,
                    toLat = firstStop.lat,
                    toLng = firstStop.lng,
                    distanceKm = walkKm,
                    minutes = (walkKm / WALK_SPEED_KMH) * 60.0
                )
            }
            geometry += listOf(firstStop.lng, firstStop.lat)
        }

        class ActiveRide(
            val directedRouteId: String,
            val baseRoute: TransitRoute,
            val boardStop: Stop,
            var alightStop: Stop,
            val visitedStops: MutableList<Stop>,
            var km: Double,
            var minutes: Double
        )

        var activeRide: ActiveRide? = null

        fun flushRide() {
            val r = activeRide ?: return
            val dr = directedMap[r.directedRouteId]
            val fullRide = dr != null &&
                dr.stops.firstOrNull()?.id == r.boardStop.id &&
                dr.stops.lastOrNull()?.id == r.alightStop.id

            // Zero fake or estimated fares: emit a numeric fare ONLY when a real observed
            // full-route fare is documented on this service.
            val observedFullFare = GeoMath.applyObservedFare(r.baseRoute.fareRegular, fareType)
            val verifiedFare: Double?
            val fareSource: String
            val fareNote: String?

            if (observedFullFare != null && fullRide) {
                verifiedFare = observedFullFare
                fareSource = "observed"
                fareNote = r.baseRoute.fareNote.ifBlank { null }
            } else if (observedFullFare != null) {
                verifiedFare = null
                fareSource = "unverified"
                fareNote = "Partial segment — full-route observed fare is ${GeoMath.formatPeso(observedFullFare)}; ask driver for partial fare."
            } else {
                verifiedFare = null
                fareSource = "unverified"
                fareNote = r.baseRoute.fareNote.ifBlank { "No fixed fare on file — confirm with driver." }
            }

            val coords = r.baseRoute.coords
            val bIdx = r.baseRoute.stopIdx[r.boardStop.id]
            val aIdx = r.baseRoute.stopIdx[r.alightStop.id]
            if (coords.size >= 2 && bIdx != null && aIdx != null &&
                bIdx in coords.indices && aIdx in coords.indices
            ) {
                val slice = if (bIdx <= aIdx) {
                    coords.subList(bIdx, aIdx + 1)
                } else {
                    coords.subList(aIdx, bIdx + 1).reversed()
                }
                geometry.addAll(slice)
            } else {
                r.visitedStops.forEach { s -> geometry += listOf(s.lng, s.lat) }
            }

            val legKm = if (fullRide && r.baseRoute.distanceKm > 0.0) r.baseRoute.distanceKm else r.km

            legs += TripLeg(
                type = "ride",
                fromName = r.boardStop.name,
                fromLat = r.boardStop.lat,
                fromLng = r.boardStop.lng,
                toName = r.alightStop.name,
                toLat = r.alightStop.lat,
                toLng = r.alightStop.lng,
                distanceKm = legKm,
                minutes = r.minutes,
                routeId = r.baseRoute.id,
                routeCode = r.baseRoute.code,
                routeName = r.baseRoute.name,
                mode = r.baseRoute.mode,
                color = r.baseRoute.color,
                fare = verifiedFare,
                fareSource = fareSource,
                fareNote = fareNote,
                routeNote = r.baseRoute.notes.ifBlank { null },
                stopNames = r.visitedStops.map { it.name },
                instructionType = "public_transit",
                verified = r.baseRoute.verified
            )
            activeRide = null
        }

        for (step in steps) {
            if (step.rideEdge != null && step.fromStopId != null) {
                val fStop = stopMap[step.fromStopId] ?: continue
                val tStop = stopMap[step.rideEdge.toStopId] ?: continue
                val current = activeRide
                if (current != null && current.directedRouteId == step.rideEdge.directedRouteId) {
                    current.alightStop = tStop
                    current.visitedStops += tStop
                    current.km += step.rideEdge.km
                    current.minutes += step.rideEdge.minutes
                } else {
                    flushRide()
                    activeRide = ActiveRide(
                        directedRouteId = step.rideEdge.directedRouteId,
                        baseRoute = step.rideEdge.baseRoute,
                        boardStop = fStop,
                        alightStop = tStop,
                        visitedStops = mutableListOf(fStop, tStop),
                        km = step.rideEdge.km,
                        minutes = step.rideEdge.minutes
                    )
                }
            } else if (step.walkFromStopId != null) {
                flushRide()
                val wFrom = stopMap[step.walkFromStopId]
                val wTo = stopMap[step.stopId]
                if (wFrom != null && wTo != null && wFrom.id != wTo.id) {
                    val d = GeoMath.roadApproxKm(wFrom.lat, wFrom.lng, wTo.lat, wTo.lng)
                    legs += TripLeg(
                        type = "walk",
                        fromName = wFrom.name,
                        fromLat = wFrom.lat,
                        fromLng = wFrom.lng,
                        toName = wTo.name,
                        toLat = wTo.lat,
                        toLng = wTo.lng,
                        distanceKm = d,
                        minutes = (d / WALK_SPEED_KMH) * 60.0,
                        instructionType = "walk_road"
                    )
                    geometry += listOf(wFrom.lng, wFrom.lat)
                    geometry += listOf(wTo.lng, wTo.lat)
                }
            } else {
                flushRide()
            }
        }
        flushRide()

        val lastStopId = steps.lastOrNull()?.stopId ?: firstStopId
        val lastStop = lastStopId?.let { stopMap[it] }
        if (lastStop != null) {
            val endWalkKm = GeoMath.roadApproxKm(lastStop.lat, lastStop.lng, to.lat, to.lng)
            if (endWalkKm > 0.03) {
                legs += TripLeg(
                    type = "walk",
                    fromName = lastStop.name,
                    fromLat = lastStop.lat,
                    fromLng = lastStop.lng,
                    toName = to.name.ifBlank { "Destination" },
                    toLat = to.lat,
                    toLng = to.lng,
                    distanceKm = endWalkKm,
                    minutes = (endWalkKm / WALK_SPEED_KMH) * 60.0,
                    instructionType = "walk_road"
                )
            }
        }
        geometry += listOf(to.lng, to.lat)

        if (legs.isEmpty()) {
            return PlanResult(null, "You are already at your destination!")
        }

        val rideLegs = legs.filter { it.type == "ride" }
        val walkKm = legs.filter { it.type == "walk" }.sumOf { it.distanceKm }
        val totalMinutes = legs.sumOf { it.minutes }
        val totalKm = legs.sumOf { it.distanceKm }
        val hasUnverified = rideLegs.any { it.fare == null }
        val observedSubtotal = rideLegs.mapNotNull { it.fare }.sum()
        val totalFare = if (!hasUnverified && rideLegs.isNotEmpty()) observedSubtotal else null
        val overallSource = when {
            !hasUnverified && rideLegs.isNotEmpty() -> "observed"
            observedSubtotal > 0.0 -> "partial"
            else -> "unverified"
        }
        val verSummary = when {
            rideLegs.isNotEmpty() && rideLegs.all { it.verified } -> "verified"
            rideLegs.any { it.verified } -> "partial"
            else -> "unverified"
        }

        return PlanResult(
            plan = TripPlan(
                fromName = from.name.ifBlank { firstStop?.name ?: "Origin" },
                toName = to.name.ifBlank { lastStop?.name ?: "Destination" },
                legs = legs,
                totalMinutes = totalMinutes,
                totalDistanceKm = totalKm,
                walkDistanceKm = walkKm,
                totalFare = totalFare,
                observedFareSubtotal = observedSubtotal,
                hasUnverifiedFare = hasUnverified,
                transfers = max(0, rideLegs.size - 1),
                fareType = fareType,
                fareSource = overallSource,
                verificationSummary = verSummary,
                geometry = geometry
            )
        )
    }
}

data class SaniReply(
    val text: String,
    val plan: TripPlan? = null,
    val suggestions: List<String> = emptyList()
)

object SaniAssistantEngine {
    private val stopWords = setOf(
        "ang", "sa", "ng", "ug", "og", "to", "from", "the", "a", "an", "please", "po",
        "padulong", "papuntang", "papunta", "mula", "galing", "unsay", "sakyan", "sakay",
        "asa", "unsa", "angay", "pila", "pamasahe", "fare", "man", "ba", "ko", "akong",
        "my", "i", "go", "going", "how", "much", "is", "do", "does", "can", "you", "tell",
        "me", "route", "jeep", "jeepney", "tricycle", "trike", "near", "nearest", "which", "what",
        "where", "duol", "malapit", "para", "for", "and", "or", "via", "anong", "sasakyan",
        "magkano", "paano", "pumunta", "get"
    )

    fun greeting(lang: String): String = if (lang == "fil") {
        "Kumusta! Ako si SANI, ang iyong commute assistant sa Marinduque. Magtanong tungkol sa ruta ng jeepney at tricycle, opisyal na pamasaheng galing sa driver, malapit na sakayan, o direksyon — halimbawa \"Paano pumunta ng Balanacan Port galing Boac?\""
    } else {
        "Hi! I'm SANI, your Marinduque commute assistant. Ask me about jeepney & tricycle routes, driver-published fares, nearby stops, or directions — for example \"How do I get to Balanacan Port from Boac?\""
    }

    private fun normalize(text: String): String =
        text.lowercase()
            .replace(Regex("[’']"), "")
            .replace(Regex("[^a-z0-9\\s,.-]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

    private fun tokenize(text: String): List<String> =
        normalize(text).split(Regex("[\\s,.]+")).filter { it.length > 1 && it !in stopWords }

    private fun matchPlace(
        query: String,
        stops: List<Stop>,
        savedPlaces: List<SavedPlace>
    ): GeoPoint? {
        val tokens = tokenize(query)
        if (tokens.isEmpty()) return null
        val candidates = stops.map { GeoPoint(it.name, it.lat, it.lng) } +
            savedPlaces.map { GeoPoint("${it.label} ${it.name}".trim(), it.lat, it.lng) }

        var best: GeoPoint? = null
        var bestScore = 0
        for (c in candidates) {
            val cTokens = tokenize(c.name)
            var score = 0
            for (qt in tokens) {
                for (ct in cTokens) {
                    if (ct == qt) score += 3
                    else if (ct.startsWith(qt) || qt.startsWith(ct)) score += 2
                }
            }
            val normName = normalize(c.name)
            if (normName.contains(tokens.joinToString(" "))) score += 3
            if (Regex("\\b(port|town center|terminal)\\b", RegexOption.IGNORE_CASE).containsMatchIn(c.name)) {
                score += 1
            }
            if (score > bestScore) {
                bestScore = score
                best = c
            }
        }
        return if (bestScore >= 2) best else null
    }

    fun answer(
        message: String,
        lang: String,
        fareType: String,
        currentOrigin: GeoPoint?,
        routes: List<TransitRoute>,
        stops: List<Stop>,
        savedPlaces: List<SavedPlace>
    ): SaniReply {
        val norm = normalize(message)
        val isFil = lang == "fil"

        val intent = when {
            Regex("pila|pamasahe|fare|magkano|kuwenta|price").containsMatchIn(norm) -> "fare"
            Regex("duol|near|nearby|malapit|lapit|sakayan").containsMatchIn(norm) &&
                !Regex("papunta|to|from|galing|mula").containsMatchIn(norm) -> "nearby"
            Regex("sakyan|sakay|papuntang|papunta|padulong|route|ruta|going|get to|pumunta|paingon|unsay|from|to").containsMatchIn(norm) -> "route"
            else -> "general"
        }

        if (intent == "nearby") {
            val origin = currentOrigin ?: GeoPoint("Boac Town Center", 13.44661, 121.84173)
            val near = TripPlannerEngine.nearestStops(origin, stops, 4)
            val lines = near.joinToString("\n") { (s, km) ->
                val distStr = if (km < 1.0) "${(km * 1000).roundToInt()} m" else "%.1f km".format(km)
                "• ${s.name} ($distStr)"
            }
            val header = if (isFil) {
                "Ang pinakamalapit na sakayan sa ${origin.name.ifBlank { "iyo" }} ay:"
            } else {
                "The closest mapped stops near ${origin.name.ifBlank { "you" }} are:"
            }
            return SaniReply(
                text = "$header\n$lines",
                suggestions = listOf(
                    "Anong sasakyan papuntang ${near.firstOrNull()?.first?.name ?: "Balanacan Port"}?",
                    "Magkano ang pamasahe papuntang Santa Cruz?"
                )
            )
        }

        val destMatch = Regex("(?:papuntang|papunta|padulong|paingon|going to|get to|pumunta(?:\\s+sa|\\s+ng)?|to)\\s+([a-z0-9\\s]+)").find(norm)
        val origMatch = Regex("(?:mula(?:\\s+sa)?|galing(?:\\s+sa)?|from)\\s+([a-z0-9\\s]+)").find(norm)

        val destRaw = (destMatch?.groupValues?.getOrNull(1) ?: norm)
            .split(Regex("\\b(?:mula|galing|gikan|from)\\b(?:\\s+sa)?"))
            .firstOrNull()
            .orEmpty()
        val origRaw = origMatch?.groupValues?.getOrNull(1)
            ?.split(Regex("\\b(?:papuntang|papunta|to|going)\\b"))
            ?.firstOrNull()
            .orEmpty()

        val destPlace = matchPlace(destRaw, stops, savedPlaces) ?: matchPlace(message, stops, savedPlaces)
        val origPlace = if (origRaw.isNotBlank()) matchPlace(origRaw, stops, savedPlaces) else null

        if (intent == "fare" && destPlace == null) {
            return SaniReply(
                text = if (isFil) {
                    "Aling biyahe ang nais mong tingnan? Sabihin ang bayan o port (hal. \"Pamasahe mula Boac papuntang Gasan\"), o buksan ang Observed fare guide para sa lahat ng dokumentadong pamasahe."
                } else {
                    "Which trip would you like to check? Name a town or port (e.g. \"Fare from Boac to Gasan\"), or open the Observed fare guide to see all documented fares."
                },
                suggestions = listOf(
                    "Magkano ang pamasahe mula Boac papuntang Balanacan Port?",
                    "How much is the fare from Boac to Buenavista?"
                )
            )
        }

        if (destPlace == null) {
            return SaniReply(
                text = if (isFil) {
                    "Makakatulong ako sa ruta ng jeep, aktwal na naobserbahang pamasahe, at malapit na sakayan sa Marinduque. Subukan: \"Anong sasakyan papuntang Balanacan Port?\" o \"Magkano pamasahe papuntang Gasan?\""
                } else {
                    "I can help with Marinduque jeepney routes, documented observed fares, and nearby stops. Try asking \"How do I get from Boac to Balanacan Port?\" or \"What's near me?\""
                },
                suggestions = listOf(
                    "How do I get from Boac to Balanacan Port?",
                    "Magkano ang pamasahe papuntang Gasan?",
                    "Saan ang pinakamalapit na sakayan?"
                )
            )
        }

        val resolvedOrigin = origPlace ?: currentOrigin ?: GeoPoint("Boac Town Center", 13.44661, 121.84173)
        if (abs(resolvedOrigin.lat - destPlace.lat) < 0.001 && abs(resolvedOrigin.lng - destPlace.lng) < 0.001) {
            return SaniReply(
                text = if (isFil) {
                    "Nasa ${destPlace.name} ka na! Subukan magtanong ng ibang destinasyon tulad ng Balanacan Port, Gasan, o Santa Cruz."
                } else {
                    "Your origin and destination are both ${destPlace.name}. Try naming another origin such as \"from Balanacan Port to ${destPlace.name}\"."
                },
                suggestions = listOf(
                    "How do I get from Balanacan Port to Boac?",
                    "How do I get from Boac to Santa Cruz?"
                )
            )
        }

        val result = TripPlannerEngine.planTrip(resolvedOrigin, destPlace, routes, stops, fareType)
        val plan = result.plan
        if (plan != null) {
            val sb = StringBuilder()
            val transferLabel = when {
                plan.transfers == 0 -> if (isFil) "direkta" else "direct"
                plan.transfers == 1 -> "1 transfer"
                else -> "${plan.transfers} transfers"
            }
            val fareSummary = GeoMath.formatPlanFare(plan)
            sb.append(
                if (isFil) {
                    "Ito ang pinakamabilis na ruta (${GeoMath.formatMinutes(plan.totalMinutes)} · $fareSummary · $transferLabel):\n"
                } else {
                    "Here's the fastest way I found (${GeoMath.formatMinutes(plan.totalMinutes)} · $fareSummary · $transferLabel):\n"
                }
            )
            var stepNo = 1
            for (leg in plan.legs) {
                if (leg.type == "walk") {
                    if (leg.distanceKm < 0.05) continue
                    val meters = (leg.distanceKm * 1000).roundToInt()
                    val walkWord = if (isFil) "Lakad" else "Walk"
                    sb.append("${stepNo++}. $walkWord $meters m: ${leg.fromName} → ${leg.toName}\n")
                } else {
                    val boardWord = if (isFil) "Sumakay sa" else "Board at"
                    val alightWord = if (isFil) "bumaba sa" else "alight at"
                    val rideWord = if (isFil) "Sakay" else "Ride"
                    val legFareLabel = if (leg.fare != null) {
                        "${GeoMath.formatPeso(leg.fare)} observed"
                    } else {
                        leg.fareNote ?: if (isFil) "itanong ang pamasahe sa driver" else "confirm fare with driver"
                    }
                    sb.append("${stepNo++}. $rideWord ${leg.routeCode} (${leg.routeName}): $boardWord ${leg.fromName}, $alightWord ${leg.toName} ($legFareLabel).\n")
                }
            }
            sb.append(
                if (isFil) {
                    "Aktwal na naobserbahang pamasahe lang ang ipinapakita — kumpirmahin palagi sa driver bago sumakay."
                } else {
                    "Only documented observed fares are shown — always confirm the signboard and fare with the driver before boarding."
                }
            )
            return SaniReply(
                text = sb.toString().trim(),
                plan = plan,
                suggestions = listOf(
                    "How do I get from ${destPlace.name} to Torrijos?",
                    "Magkano ang pamasahe papuntang Buenavista?"
                )
            )
        }

        // Honest off-highway answer — NEVER fabricate a fake distance-formula fare
        val approxKm = GeoMath.roadApproxKm(resolvedOrigin.lat, resolvedOrigin.lng, destPlace.lat, destPlace.lng)
        val noFareText = if (isFil) {
            "Ang ${destPlace.name} ay humigit-kumulang %.1f km mula sa ${resolvedOrigin.name}. Walang nakatalang fixed jeepney fare para sa segment na ito — kumpirmahin ang pamasahe sa driver o tricycle operator. %s"
                .format(approxKm, result.message.orEmpty())
        } else {
            "${destPlace.name} is about %.1f km from ${resolvedOrigin.name}. No documented observed jeepney fare is on file for this segment — confirm the fare directly with the driver or tricycle operator. %s"
                .format(approxKm, result.message.orEmpty())
        }
        return SaniReply(
            text = noFareText.trim(),
            suggestions = listOf("How do I get from Boac to Gasan?", "Saan ang pinakamalapit na sakayan?")
        )
    }
}
