// Native review in the browser: draft badges turn into "reviewed by a native speaker" where a reviewer marked the exact text
// correct, and native reviewers (and the admin) get buttons to mark an item correct or to suggest a change.
import { apiUrl, audioEnabled, authed, canReview as hasReviewRight, getSession, viewingAsLearner } from "./audio";

const canReview = (s: ReturnType<typeof getSession>): boolean => hasReviewRight(s) && !viewingAsLearner(s);
import { whenText } from "../lib/when";

type Mine = Record<string, { ok: string | null; okAt?: number | null; s: { sid: string; h: string; text: string; status: string; note: string | null; at?: number; resolvedAt?: number | null }[] }>;

const KEPT = "opentagalog.reviewed.v1";

/** item id -> hash of the reviewed text. Kept for offline use. */
export async function loadReviewed(): Promise<Record<string, string>> {
    if (!audioEnabled()) return {};
    try {
        const r = await fetch(apiUrl("/reviews"));
        if (r.ok) {
            const ok = ((await r.json()) as { ok: Record<string, string> }).ok ?? {};
            try {
                localStorage.setItem(KEPT, JSON.stringify(ok));
            } catch {
                /* storage full */
            }
            return ok;
        }
    } catch {
        /* offline: use the kept copy */
    }
    try {
        return JSON.parse(localStorage.getItem(KEPT) ?? "{}");
    } catch {
        return {};
    }
}

export async function loadMine(): Promise<Mine> {
    if (!canReview(getSession())) return {};
    const r = await authed("/review/mine").catch(() => null);
    return r?.ok ? ((await r.json()) as Mine) : {};
}

export async function postReview(id: string, h: string, verdict: "ok" | "change", text = ""): Promise<string | null> {
    const r = await authed("/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, h, verdict, text }) });
    if (r.ok) return null;
    return ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Could not save (${r.status}).`;
}

/** A small dialog asking what should change. Resolves to the text, or null when cancelled. */
export function askSuggestion(title: string, current: string[]): Promise<string | null> {
    return new Promise((resolve) => {
        const d = document.createElement("dialog");
        d.style.cssText = "max-width:min(34rem,94vw);border:1px solid var(--border);border-radius:12px;background:var(--bg);color:var(--fg);padding:1.25rem";
        d.innerHTML = `<h2 style="margin-top:0"></h2><p class="muted" data-current></p>
          <label>What should change? Write the correct form, or what is wrong.<br /><textarea rows="5" style="width:100%;font:inherit" maxlength="1000"></textarea></label>
          <p class="muted">An admin reads your suggestion and tells you by email what was done with it.</p>
          <p><button type="button" data-send>Send suggestion</button> <button type="button" data-cancel>Cancel</button></p>`;
        (d.querySelector("h2") as HTMLElement).textContent = title;
        (d.querySelector("[data-current]") as HTMLElement).textContent = current.join("  |  ");
        document.body.append(d);
        const text = d.querySelector("textarea") as HTMLTextAreaElement;
        const close = (v: string | null) => {
          d.close();
          d.remove();
          resolve(v);
        };
        d.querySelector("[data-send]")!.addEventListener("click", () => (text.value.trim().length >= 2 ? close(text.value.trim()) : text.focus()));
        d.querySelector("[data-cancel]")!.addEventListener("click", () => close(null));
        d.addEventListener("cancel", () => close(null));
        d.showModal();
        text.focus();
      });
}

/** The reviewer's buttons for one item. `lines` is the item's text, shown in the suggestion dialog. */
export function reviewControls(id: string, h: string, title: string, lines: string[], mine: Mine, onChange: () => void): HTMLElement {
  const box = document.createElement("span");
  box.className = "review-controls";
  const state = document.createElement("span");
  state.className = "muted";
  const m = mine[id];
  const open = (m?.s ?? []).filter((x) => x.status === "open" && x.h === h);
  const last = (m?.s ?? []).filter((x) => x.h === h).pop();
  const at = (t?: number | null) => (t ? ` (${whenText(t)})` : "");
  if (open.length) state.textContent = ` You suggested a change${at(open[open.length - 1].at)}: waiting for the admin.`;
  else if (last?.status === "applied") state.textContent = ` Your suggestion${at(last.at)} was used${at(last.resolvedAt)}${last.note ? `: ${last.note}` : ""}.`;
  else if (last?.status === "dismissed") state.textContent = ` Your suggestion${at(last.at)} was not used${at(last.resolvedAt)}${last.note ? `: ${last.note}` : ""}.`;
  else if (m?.ok === h) state.textContent = ` You marked this correct${at(m.okAt)}.`;
  const ok = document.createElement("button");
  ok.type = "button";
  ok.textContent = "Correct";
  ok.title = "Mark this exactly as it is as correct";
  const change = document.createElement("button");
  change.type = "button";
  change.textContent = "Needs a change";
  const fail = (e: string | null) => {
    if (e) state.textContent = ` ${e}`;
    else onChange();
  };
  ok.addEventListener("click", async () => {
    ok.disabled = true;
    fail(await postReview(id, h, "ok"));
    ok.disabled = false;
  });
  change.addEventListener("click", async () => {
    const text = await askSuggestion(title, lines);
    if (text) fail(await postReview(id, h, "change", text));
  });
  box.append(" ", ok, " ", change, state);
  return box;
}

/** Turns the draft badges on this page into reviewed badges where the stored review matches, and adds buttons for reviewers. */
export async function applyBadges(): Promise<void> {
  const badges = [...document.querySelectorAll<HTMLElement>(".badge[data-review-id]")];
  if (badges.length === 0) return;
  const reviewer = canReview(getSession());
  const [reviewed, mine] = await Promise.all([loadReviewed(), loadMine()]);
  for (const b of badges) {
    const id = b.dataset.reviewId!;
    const h = b.dataset.reviewHash!;
    b.parentElement?.querySelectorAll(".review-controls").forEach((n) => n.remove());
    if (reviewed[id] === h) {
      b.textContent = "reviewed by a native speaker";
      b.classList.add("ok");
      b.title = "Checked by a native speaker";
    }
    if (reviewer) {
      const title = b.closest("tr")?.textContent?.trim().replace(/\s+/g, " ").slice(0, 120) ?? document.title;
      b.after(reviewControls(id, h, title, [title], mine, () => void applyBadges()));
    }
  }
  if (reviewer) showAnswerKeys();
}

/** Reviewers see the correct answer under each exercise. */
function showAnswerKeys(): void {
  document.querySelectorAll<HTMLElement>(".exercise").forEach((ex) => {
    if (ex.querySelector(".review-key")) return;
    const key = JSON.parse(ex.dataset.key ?? "{}");
    let text = "";
    if (ex.dataset.type === "multiple-choice") text = ex.querySelectorAll<HTMLElement>("[data-choice]")[key.answer]?.textContent ?? "";
    else if (ex.dataset.type === "fill-blank") text = (key.answers ?? []).join(" / ");
    else text = (key.pairs ?? []).map((x: { left: string; right: string }) => `${x.left} = ${x.right}`).join("; ");
    const p = document.createElement("p");
    p.className = "review-key";
    p.textContent = `Answer key (for reviewers): ${text}`;
    ex.querySelector("p")?.after(p);
  });
}
