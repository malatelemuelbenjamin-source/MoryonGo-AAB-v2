import React, { useMemo, useState } from "react";
import { useMoryon } from "../context/MoryonContext";
import type { CommunityPost } from "../types/moryon";

export const CommunityScreen: React.FC = () => {
  const { posts, upvotePost, addPostComment, setActiveModal } = useMoryon();
  const [filter, setFilter] = useState<"all" | CommunityPost["kind"]>("all");
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const filtered = useMemo(
    () => (filter === "all" ? posts : posts.filter((p) => p.kind === filter)),
    [posts, filter]
  );

  return (
    <>
      <header className="tab-header stack-10">
        <div className="row-between">
          <div>
            <h1>Community</h1>
            <p className="body-sm">Live Marinduque commuter updates · Zero fake posts</p>
          </div>
          <button
            className="crimson-btn"
            type="button"
            style={{ width: "auto", minHeight: 40, padding: "0 14px" }}
            onClick={() => setActiveModal({ type: "new_post" })}
          >
            + Post
          </button>
        </div>

        <div className="chip-scroll">
          {(
            [
              ["all", "All"],
              ["route", "Routes"],
              ["terminal", "Terminals"],
              ["question", "Questions"]
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              className={`filter-chip${filter === k ? " active" : ""}`}
              type="button"
              onClick={() => setFilter(k)}
            >
              {l}
            </button>
          ))}
        </div>
      </header>

      <div className="scroll-body">
        {filtered.length === 0 ? (
          <div className="moryon-card pad-14 stack-8" style={{ textAlign: "center", padding: "28px 18px" }}>
            <div style={{ fontSize: "1.8rem" }}>💬</div>
            <div className="title-md">No community posts yet</div>
            <p className="body-sm">
              All placeholder posts have been removed. Share a real Jeepney or Tricycle terminal update across Marinduque.
            </p>
          </div>
        ) : (
          filtered.map((p) => {
            const expanded = expandedPostId === p.id;
            const draft = replyDrafts[p.id] || "";
            return (
              <div key={p.id} className="moryon-card pad-14 stack-8">
                <div className="row-between">
                  <span className="mode-badge jeepney">{p.kind.toUpperCase()}</span>
                  <span className="body-sm">{p.authorName}</span>
                </div>
                <div className="title-md">{p.title}</div>
                <p className="body-sm" style={{ color: "var(--ink)" }}>
                  {p.body}
                </p>
                <div className="row-between">
                  <button
                    className="outline-btn"
                    type="button"
                    style={{ width: "auto", minHeight: 34, padding: "0 12px", borderRadius: 10 }}
                    onClick={() => upvotePost(p.id)}
                  >
                    ▲ {p.score || 0}
                  </button>
                  <button
                    className="outline-btn"
                    type="button"
                    style={{ width: "auto", minHeight: 34, padding: "0 12px", borderRadius: 10 }}
                    onClick={() => setExpandedPostId((cur) => (cur === p.id ? null : p.id))}
                  >
                    💬 {(p.comments || []).length} replies
                  </button>
                </div>

                {expanded && (
                  <div className="stack-8" style={{ marginTop: 6 }}>
                    <div className="h-divider" />
                    {(p.comments || []).length === 0 ? (
                      <div className="body-sm">No replies yet. Add helpful info for fellow commuters.</div>
                    ) : (
                      (p.comments || []).map((c) => (
                        <div
                          key={c.id}
                          style={{
                            borderRadius: 10,
                            background: "var(--surface-2)",
                            padding: "8px 10px"
                          }}
                        >
                          <div className="label-xs">{c.authorName}</div>
                          <div className="body-sm" style={{ color: "var(--ink)" }}>
                            {c.text}
                          </div>
                        </div>
                      ))
                    )}
                    <form
                      className="row"
                      style={{ gap: 6 }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!draft.trim()) return;
                        addPostComment(p.id, draft);
                        setReplyDrafts((prev) => ({ ...prev, [p.id]: "" }));
                      }}
                    >
                      <input
                        className="field-input grow"
                        placeholder="Write a reply…"
                        value={draft}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                      />
                      <button
                        className="crimson-btn"
                        type="submit"
                        style={{ width: "auto", minHeight: 40, padding: "0 12px" }}
                      >
                        Send
                      </button>
                    </form>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </>
  );
};
