import { Html } from "effect/ui/html";

export const lifecycleAlt =
  "Ticket lifecycle state diagram: Backlog with no stage label moves through Plan (stage:plan), Spec (stage:spec), Implement (stage:implement), Review (stage:review), Validate (stage:validate), Release (stage:release), and Follow-up (stage:follow-up) to CLOSED. Blocked or escalated checks go to the human, and review revisions cap at 3 rounds.";

export const lifecycleCaption =
  "Ticket lifecycle from backlog to closed. Each owning stage replaces the previous stage label; blocked or low-confidence checks escalate to the human, and the review fix loop caps at 3 rounds.";

export function LifecycleFigure<M>(h: Html.H<M>) {
  return h.figure.class("lifecycle-diagram").children(
    h.img.attrs({
      alt: lifecycleAlt,
      src: "/diagrams/ticket-lifecycle.svg",
    }),
    h.figcaption(lifecycleCaption),
  );
}
