package com.example.domain

import com.example.data.FareRule
import com.example.data.GeoPoint
import com.example.data.SavedPlace
import com.example.data.Stop
import com.example.data.TransitRoute
import com.example.data.TripLeg
import com.example.data.TripPlan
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
}

object FareEngine {
    val defaultRules: Map<String, FareRule> = mapOf(
        "puj_regular" to FareRule("puj_regular", "Jeepney regular", 13.0, 4.0, 1.8, 0.25),
        "puj_discounted" to FareRule("puj_discounted", "Jeepney student / senior / PWD", 10.0, 4.0, 1.44, 0.25),
        "bus_regular" to FareRule("bus_regular", "Bus / van regular", 15.0, 5.0, 2.65, 0.25),
        "bus_discounted" to FareRule("bus_discounted", "Bus / van student / senior / PWD", 12.0, 5.0, 2.12, 0.25),
        "multicab_regular" to FareRule("multicab_regular", "Multicab regular", 13.0, 4.0, 1.8, 0.25),
        "multicab_discounted" to FareRule("multicab_discounted", "Multicab student / senior / PWD", 10.0, 4.0, 1.44, 0.25)
    )

    fun computeFare(
        distanceKm: Double,
        fareType: String = "regular",
        fareClass: String = "puj",
        rules: List<FareRule> = emptyList()
    ): Double {
        val normalizedClass = when (fareClass.lowercase()) {
            "bus", "van" -> "bus"
            "multicab" -> "multicab"
            else -> "puj"
        }
        val key = "${normalizedClass}_${if (fareType == "discounted") "discounted" else "regular"}"
        val rule = rules.firstOrNull { it.code == key } ?: defaultRules[key] ?: defaultRules["puj_regular"]!!
        val safeKm = max(0.0, distanceKm)
        val extraKm = max(0.0, safeKm - rule.baseKm)
        val raw = rule.baseFare + extraKm * rule.perKm
        val rounded = if (rule.rounding > 0.0) {
            round(raw / rule.rounding) * rule.rounding
        } else {
            raw
        }
        return max(rule.baseFare, rounded)
    }
}

data class PlanResult(
    val plan: TripPlan? = null,
    val message: String? = null
)

object TripPlannerEngine {
    private const val WALK_SPEED_KMH = 4.6
    private const val JEEP_SPEED_KMH = 17.0
    private const val BUS_SPEED_KMH = 21.0
    private const val MULTICAB_SPEED_KMH = 18.0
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
        "bus" -> BUS_SPEED_KMH
        "multicab" -> MULTICAB_SPEED_KMH
        else -> JEEP_SPEED_KMH
    }

    fun nearestStops(point: GeoPoint, stops: List<Stop>, limit: Int = 6): List<Pair<Stop, Double>> {
        return stops
            .map { stop -> stop to GeoMath.roadApproxKm(point.lat, point.lng, stop.lat, stop.lng) }
            .sortedBy { it.second }
            .take(limit)
    }

    fun planTrip(
        from: GeoPoint,
        to: GeoPoint,
        routes: List<TransitRoute>,
        stops: List<Stop>,
        fareType: String = "regular",
        fareRules: List<FareRule> = emptyList()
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

        // Only consider stops that actually belong to at least one route
        val networkStops = stops.filter { stopRoutes.containsKey(it.id) }
        val startCandidates = nearestStops(from, networkStops, 8).filter { it.second <= MAX_WALK_KM }
        val endCandidates = nearestStops(to, networkStops, 8).filter { it.second <= MAX_WALK_KM }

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

            // Continue along current route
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

            // Board or transfer to another route at this stop
            for (rId in stopRoutes[stopId].orEmpty()) {
                if (rId == curRoute) continue
                val penalty = if (curRoute == "start" || curRoute == "walk") BOARD_WAIT_MIN else TRANSFER_WAIT_MIN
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

            // Walk to nearby stop
            for (w in walkAdj[stopId].orEmpty()) {
                val nextKey = "${w.toStopId}|walk"
                val nextCost = cur.cost + w.minutes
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

        // Reconstruct path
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

            val baseObserved = r.baseRoute.fareRegular
            val computedFare: Double
            val fareSource: String
            if (baseObserved != null) {
                val baseVal = if (fullRide) {
                    baseObserved
                } else if (r.baseRoute.distanceKm > 0.0) {
                    min(baseObserved, max(13.0, round(baseObserved * (r.km / r.baseRoute.distanceKm))))
                } else {
                    baseObserved
                }
                computedFare = if (fareType == "discounted") round(baseVal * 0.8 * 4.0) / 4.0 else baseVal
                fareSource = "observed"
            } else {
                val distForFare = if (fullRide && r.baseRoute.distanceKm > 0.0) r.baseRoute.distanceKm else r.km
                computedFare = FareEngine.computeFare(distForFare, fareType, r.baseRoute.fareClass, fareRules)
                fareSource = "estimate"
            }

            // Slice exact real road geometry from the route if indices are present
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
                fare = computedFare,
                fareSource = fareSource,
                routeNote = r.baseRoute.notes.ifBlank { null },
                stopNames = r.visitedStops.map { it.name }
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
                        minutes = (d / WALK_SPEED_KMH) * 60.0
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
                    minutes = (endWalkKm / WALK_SPEED_KMH) * 60.0
                )
            }
        }
        geometry += listOf(to.lng, to.lat)

        if (legs.isEmpty()) {
            return PlanResult(null, "You are already at your destination!")
        }

        val rideLegs = legs.filter { it.type == "ride" }
        val totalMinutes = legs.sumOf { it.minutes }
        val totalKm = legs.sumOf { it.distanceKm }
        val totalFare = rideLegs.sumOf { it.fare }
        val overallSource = if (rideLegs.any { it.fareSource == "observed" }) "observed" else "estimate"

        return PlanResult(
            plan = TripPlan(
                fromName = from.name.ifBlank { firstStop?.name ?: "Origin" },
                toName = to.name.ifBlank { lastStop?.name ?: "Destination" },
                legs = legs,
                totalMinutes = totalMinutes,
                totalDistanceKm = totalKm,
                totalFare = totalFare,
                transfers = max(0, rideLegs.size - 1),
                fareType = fareType,
                fareSource = overallSource,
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
        "me", "route", "jeep", "jeepney", "bus", "near", "nearest", "which", "what",
        "where", "duol", "malapit", "para", "for", "and", "or", "via", "anong", "sasakyan",
        "magkano", "paano", "pumunta", "get"
    )

    fun greeting(lang: String): String = if (lang == "fil") {
        "Kumusta! Ako si SANI, ang iyong commute assistant sa Marinduque. Magtanong tungkol sa ruta ng jeep, pamasahe, malapit na sakayan, o direksyon — halimbawa \"Paano pumunta ng Balanacan Port galing Boac?\""
    } else {
        "Hi! I'm SANI, your Marinduque commute assistant. Ask me about jeepney routes, observed fares, nearby stops, or directions — for example \"How do I get to Balanacan Port from Boac?\""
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
        fareRules: List<FareRule>,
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
                    "Aling biyahe ang ipe-price ko? Sabihin ang destinasyon, o buksan ang Fare guide para kalkulahin ayon sa distansya."
                } else {
                    "Which trip should I price? Name a town or port (e.g. \"Fare from Boac to Gasan\"), or open the Fare guide to calculate by distance."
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
                    "Makakatulong ako sa ruta ng jeep, pamasahe, at malapit na sakayan sa Marinduque. Subukan: \"Anong sasakyan papuntang Balanacan Port?\" o \"Magkano pamasahe papuntang Gasan?\""
                } else {
                    "I can help with Marinduque jeepney routes, observed fares, and nearby stops. Try asking \"How do I get from Boac to Balanacan Port?\" or \"What's near me?\""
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

        val result = TripPlannerEngine.planTrip(resolvedOrigin, destPlace, routes, stops, fareType, fareRules)
        val plan = result.plan
        if (plan != null) {
            val sb = StringBuilder()
            val transferLabel = when {
                plan.transfers == 0 -> if (isFil) "direkta" else "direct"
                plan.transfers == 1 -> if (isFil) "1 transfer" else "1 transfer"
                else -> "${plan.transfers} transfers"
            }
            sb.append(
                if (isFil) {
                    "Ito ang pinakamabilis na ruta (${GeoMath.formatMinutes(plan.totalMinutes)} · ${GeoMath.formatPeso(plan.totalFare)} · $transferLabel):\n"
                } else {
                    "Here's the fastest way I found (${GeoMath.formatMinutes(plan.totalMinutes)} · ${GeoMath.formatPeso(plan.totalFare)} · $transferLabel):\n"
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
                    sb.append("${stepNo++}. $rideWord ${leg.routeCode} (${leg.routeName}): $boardWord ${leg.fromName}, $alightWord ${leg.toName} (${GeoMath.formatPeso(leg.fare)}).\n")
                }
            }
            sb.append(
                if (isFil) {
                    "Tantya lamang — kumpirmahin sa driver bago sumakay."
                } else {
                    "Confirm signboard and fare with the driver before boarding."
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

        // Fallback distance fare estimate if destination is off the main highway (e.g. Maniwaya / Mt. Malindig)
        val approxKm = GeoMath.roadApproxKm(resolvedOrigin.lat, resolvedOrigin.lng, destPlace.lat, destPlace.lng)
        val reg = FareEngine.computeFare(approxKm, "regular", "puj", fareRules)
        val disc = FareEngine.computeFare(approxKm, "discounted", "puj", fareRules)
        return SaniReply(
            text = "${destPlace.name} is about %.1f km from ${resolvedOrigin.name} (est. jeepney fare %s regular / %s discounted). %s"
                .format(approxKm, GeoMath.formatPeso(reg), GeoMath.formatPeso(disc), result.message.orEmpty()),
            suggestions = listOf("How do I get from Boac to Gasan?", "Saan ang pinakamalapit na sakayan?")
        )
    }
}
