// 觀戰 at an online table: someone watching asks the host to see every
// hand, and the host lets them or says no (the table's askSeeAll /
// answerSeeAll) - for them alone, and the host can take it back.

import { Fragment, type ReactNode } from "react";
import type { TableClientMessage, TableState } from "@mjwaits/shared/protocol/table";
import "./SeeAll.css";

type Send = (msg: Exclude<TableClientMessage, { t: "hello" }>) => unknown;

// Watching with only what's face up: ask to see every hand - or stop asking,
// or ask again after a no. (The host, watching, just sees all: theirs to let.)
export function SeeAllAsk({ table, send, host = false, className = "" }: { table: TableState; send: Send; host?: boolean; className?: string }) {
  if (table.you !== null || table.seeAll) return null;
  const ask = table.seeAllAsk;
  return (
    <button
      type="button"
      className={`see-all-ask${ask === "waiting" ? " is-waiting" : ""} ${className}`}
      onClick={() => send({ t: "askSeeAll", on: ask !== "waiting" })}
      title={host ? "See every player's hand" : ask === "waiting" ? "Tap to stop asking" : "Ask the host to let you see every player's hand"}
    >
      {host ? "🎥 See all" : ask === "waiting" ? "Asked the host…" : ask === "no" ? "Host said no · Ask again" : "🎥 Ask to see all"}
    </button>
  );
}

// The host: whoever's asking to see every hand, one at a time.
export function SeeAllRequests({ table, send }: { table: TableState; send: Send }) {
  const asker = table.seeAllAsks?.[0];
  if (!asker) return null;
  const more = (table.seeAllAsks?.length ?? 1) - 1;
  return (
    // (Below the table's "Still watching?" when that's up too - not over it.)
    <div className={`see-all-requests${table.asking ? " is-lower" : ""}`} role="dialog" aria-label="Asking to see all">
      <span>
        <strong>{asker.name}</strong> is watching and asks to see every player's hand{more > 0 ? ` (+${more} more asking)` : ""}
      </span>
      <span className="see-all-buttons">
        <button type="button" onClick={() => send({ t: "answerSeeAll", id: asker.id, ok: false })}>
          No
        </button>
        <button type="button" className="is-yes" onClick={() => send({ t: "answerSeeAll", id: asker.id, ok: true })}>
          Let them
        </button>
      </span>
    </div>
  );
}

// The host: who's watching with every hand shown, each with a Stop that
// takes it back (they're told it's a no, and can ask again). `row` lays one
// out where it's shown - the lobby, the table's menu.
export function SeeAllShown({ table, send, row }: { table: TableState; send: Send; row: (name: string, stop: () => void) => ReactNode }) {
  return <>{table.seeAllIds?.map((p) => <Fragment key={p.id}>{row(p.name, () => send({ t: "answerSeeAll", id: p.id, ok: false }))}</Fragment>)}</>;
}
