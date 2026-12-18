// Episode labels and "Follow the course": which of the lessons an episode uses the learner has completed.
import { load } from "./progress";
import { loadGuided } from "./guided-store";
import { canRecord, canReview, getSession, viewingAsLearner } from "./audio";

export type Req = { id: string; title: string; href: string };

export const missingLessons = (reqs: Req[]): Req[] => {
  const p = load();
  return reqs.filter((r) => !p.lessons[r.id]?.completed);
};

/** Voice recorders and the admin see every episode: they work on the whole course and need no guidance. */
export const isRecorder = (): boolean => !viewingAsLearner() && (canRecord(getSession()) || canReview(getSession()));

export const followingCourse = (): boolean => loadGuided().on && !isRecorder();

/** Fills the status line of an episode: ready, or the lessons still to do (as links). Returns true when the episode is ready. */
export function describeStatus(target: HTMLElement, reqs: Req[]): boolean {
  const todo = missingLessons(reqs);
  target.replaceChildren();
  if (reqs.length === 0) {
    target.textContent = "Ready for you: it uses only words you meet from the start.";
    return true;
  }
  if (todo.length === 0) {
    target.textContent = "Ready for you: you have completed the lessons it uses.";
    return true;
  }
  target.append("Better after you complete: ");
  todo.forEach((r, i) => {
    if (i) target.append(", ");
    const a = document.createElement("a");
    a.href = r.href;
    a.textContent = r.title;
    target.append(a);
  });
  target.append(".");
  return false;
}
