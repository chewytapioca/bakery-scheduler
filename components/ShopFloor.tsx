import { useEffect, useRef, useState } from "react";
import { lotSlack, personFor, recipeOf, type SimState } from "@/lib/engine";
import { sprite } from "@/lib/sprites";

/**
 * Walk-in customers on the bakery picture, like a little shop sim:
 *   enter  → walk in from the door to a spot in the queue
 *   wait   → stand at the counter with a bubble showing what they ordered
 *   happy  → their order is ready: hop with a heart, holding the bread
 *   angry  → they gave up (order cancelled): stomp
 *   leave  → walk back out of the door (back view)
 * Positions are % of the picture, so it scales with the image.
 */
type Phase = "enter" | "wait" | "happy" | "angry" | "leave";
interface Customer { id: string; name: string; sprite: string; product: string; phase: Phase; placed: boolean }

const DOOR = { x: 19, y: 79 };                   // feet position at the door
const SPOTS = [86, 76, 66, 56, 46, 36];          // queue x positions, front of the line first (by the counter)
const FLOOR_Y = 97;                              // feet y on the front floor
const WALK_MS = 1800, CHEER_MS = 1700, LEAVE_MS = 1900;

export function ShopFloor({ s }: { s: SimState }) {
  const [people, setPeople] = useState<Customer[]>([]);
  const [, setTick] = useState(0);
  const lastSpot = useRef(new Map<string, number>());
  const movedAt = useRef(new Map<string, number>());
  const seen = useRef(new Set<string>());
  const lastSim = useRef<SimState | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (ms: number, fn: () => void) => { timers.current.push(setTimeout(fn, ms)); };
  const setPhase = (id: string, phase: Phase) => setPeople((ps) => ps.map((p) => (p.id === id ? { ...p, phase } : p)));
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    if (lastSim.current !== s) { // the day was reset
      lastSim.current = s;
      timers.current.forEach(clearTimeout); timers.current = [];
      seen.current = new Set(); setPeople([]); return;
    }
    // new walk-in orders → a customer walks in
    const arrivals: Customer[] = [];
    for (const id of s.orderOrder) {
      if (seen.current.has(id)) continue;
      const o = s.orders[id], who = personFor(o.customer);
      seen.current.add(id);
      if (!who || o.completedAt != null || o.status === "cancelled") continue;
      arrivals.push({ id, name: who.name, sprite: who.sprite, product: recipeOf(s, o.product).sprite, phase: "enter", placed: false });
    }
    if (arrivals.length) {
      setPeople((ps) => [...ps, ...arrivals]);
      // next frame: start the walk from the door to the queue (so the CSS transition plays)
      requestAnimationFrame(() => requestAnimationFrame(() =>
        setPeople((ps) => ps.map((p) => (arrivals.some((a) => a.id === p.id) ? { ...p, placed: true } : p)))));
      for (const a of arrivals) later(WALK_MS, () => setPeople((ps) => ps.map((p) => (p.id === a.id && p.phase === "enter" ? { ...p, phase: "wait" } : p))));
    }
    // finished or cancelled orders → react, then leave
    for (const p of people) {
      if (p.phase !== "wait" && p.phase !== "enter") continue;
      const o = s.orders[p.id];
      const outcome: Phase | null = o.completedAt != null ? "happy" : o.status === "cancelled" ? "angry" : null;
      if (!outcome) continue;
      setPhase(p.id, outcome);
      later(CHEER_MS, () => setPhase(p.id, "leave"));
      later(CHEER_MS + LEAVE_MS, () => setPeople((ps) => ps.filter((x) => x.id !== p.id)));
    }
  });

  // queue order: everyone still in the shop and not leaving, by arrival
  const inLine = people.filter((p) => p.phase !== "leave");
  const outside = Math.max(0, inLine.length - SPOTS.length);

  return (
    <div className="shop" aria-hidden="true">
      {people.map((p) => {
        const idx = inLine.indexOf(p);
        if (p.phase !== "leave" && idx >= SPOTS.length) return null; // waiting outside
        const atDoor = !p.placed || p.phase === "leave";
        // shuffling forward in the queue: take steps while gliding to the new spot
        if (p.phase !== "leave" && lastSpot.current.get(p.id) !== idx) {
          if (lastSpot.current.has(p.id)) { movedAt.current.set(p.id, performance.now()); later(WALK_MS, () => setTick((t) => t + 1)); }
          lastSpot.current.set(p.id, idx);
        }
        const shuffling = performance.now() - (movedAt.current.get(p.id) ?? -1e9) < WALK_MS;
        const x = atDoor ? DOOR.x : SPOTS[idx];
        const y = atDoor ? DOOR.y : FLOOR_Y;
        const o = s.orders[p.id];
        const late = p.phase === "wait" && o && o.completedAt == null && lotSlackFor(s, p.id) < 0;
        return (
          <div key={p.id} className={`cust ${p.phase} ${atDoor ? "far" : ""} ${shuffling ? "shuffling" : ""}`}
            style={{ left: `${x}%`, top: `${y}%`, zIndex: Math.round(y) + (SPOTS.length - Math.max(0, idx)) }}>
            {p.phase === "wait" && (
              <span className={`cust-bubble ${late ? "late" : ""}`}>
                <img src={sprite(p.product)} alt="" />{late && <b>!</b>}
              </span>
            )}
            {p.phase === "happy" && <span className="cust-pop heart">♥</span>}
            {p.phase === "angry" && <span className="cust-pop grr">hmph!</span>}
            <span className="cust-body">
              <img src={sprite(p.phase === "leave" ? `${p.sprite}-back` : p.sprite)} alt="" draggable={false} />
              {p.phase === "happy" && <img className="cust-bag" src={sprite("kit/bread-basket")} alt="" />}
            </span>
          </div>
        );
      })}
      {outside > 0 && <span className="shop-outside">+{outside} waiting outside</span>}
    </div>
  );
}

/** Least slack across the order's lots: below zero means it's running late. */
function lotSlackFor(s: SimState, orderId: string) {
  const lots = s.orders[orderId].lotIds.map((id) => s.lots[id]).filter((l) => l.stage !== "done" && l.stage !== "scrapped");
  return lots.length ? Math.min(...lots.map((l) => lotSlack(s, l))) : 0;
}