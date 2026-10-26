import { type CreatureTraits, creatureTraits } from "@/lib/avatar-creature";

const CENTER_X = 32;
const CENTER_Y = 38;
const LIGHT = "#fff";

function Ears({ traits, top }: { traits: CreatureTraits; top: number }) {
  const offset = (traits.body.width / 2) * 0.55;
  const sides = [-1, 1] as const;
  switch (traits.ears) {
    case "cat":
      return sides.map((side) => {
        const x = CENTER_X + side * offset;
        return (
          <path
            key={side}
            d={`M${x - 7},${top + 5} L${x + side * 2},${top - 9} L${x + 7},${top + 5}Z`}
            fill="currentColor"
          />
        );
      });
    case "bear":
      return sides.map((side) => (
        <circle
          key={side}
          cx={CENTER_X + side * offset * 1.25}
          cy={top + 2}
          r={6}
          fill="currentColor"
        />
      ));
    case "bunny":
      return sides.map((side) => (
        <ellipse
          key={side}
          cx={CENTER_X + side * offset * 0.7}
          cy={top - 4}
          rx={4}
          ry={11}
          fill="currentColor"
        />
      ));
    case "horns":
      return sides.map((side) => {
        const x = CENTER_X + side * offset;
        return (
          <path
            key={side}
            d={`M${x},${top + 3} Q${x + side * 6},${top - 4} ${x + side * 4},${top - 10}`}
            fill="none"
            stroke="currentColor"
            strokeWidth={4}
            strokeLinecap="round"
          />
        );
      });
    case "antenna":
      return (
        <>
          <line
            x1={CENTER_X}
            y1={top + 2}
            x2={CENTER_X}
            y2={top - 9}
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
          />
          <circle cx={CENTER_X} cy={top - 11} r={3.5} fill="currentColor" />
        </>
      );
    default:
      return null;
  }
}

function Body({ traits }: { traits: CreatureTraits }) {
  const { kind, width, height } = traits.body;
  if (kind === "rect") {
    return (
      <rect
        x={CENTER_X - width / 2}
        y={CENTER_Y - height / 2}
        width={width}
        height={height}
        rx={12}
        fill="currentColor"
      />
    );
  }
  return <ellipse cx={CENTER_X} cy={CENTER_Y} rx={width / 2} ry={height / 2} fill="currentColor" />;
}

function Eyes({ traits }: { traits: CreatureTraits }) {
  const y = CENTER_Y - 4;
  const spots =
    traits.eyes === 1
      ? [{ x: CENTER_X, y, r: 6.5 }]
      : traits.eyes === 2
        ? [
            { x: CENTER_X - 7, y, r: 5 },
            { x: CENTER_X + 7, y, r: 5 },
          ]
        : [
            { x: CENTER_X - 10, y, r: 4.5 },
            { x: CENTER_X, y: y - 3, r: 4.5 },
            { x: CENTER_X + 10, y, r: 4.5 },
          ];
  return spots.map((eye) => (
    <g key={eye.x}>
      <circle cx={eye.x} cy={eye.y} r={eye.r} fill={LIGHT} />
      {traits.plainEyes ? null : (
        <circle cx={eye.x} cy={eye.y + 0.5} r={eye.r * 0.48} fill="currentColor" />
      )}
    </g>
  ));
}

function Mouth({ traits }: { traits: CreatureTraits }) {
  const y = CENTER_Y + 9;
  const line = { fill: "none", stroke: LIGHT, strokeWidth: 2.2, strokeLinecap: "round" } as const;
  switch (traits.mouth) {
    case "open":
      return <ellipse cx={CENTER_X} cy={y + 1} rx={3} ry={3.5} fill={LIGHT} />;
    case "flat":
      return <path d={`M26,${y + 1} L38,${y + 1}`} {...line} />;
    case "cat":
      return <path d={`M24,${y} Q28,${y + 5} 32,${y} Q36,${y + 5} 40,${y}`} {...line} />;
    case "teeth":
      return (
        <>
          <path d={`M25,${y} Q32,${y + 7} 39,${y}`} {...line} />
          <rect x={29.5} y={y + 1.5} width={5} height={4} rx={1} fill={LIGHT} />
        </>
      );
    default:
      return <path d={`M26,${y} Q32,${y + 6} 38,${y}`} {...line} />;
  }
}

/** A simple creature drawn from a seed, in the text colour of its avatar. Decorative. */
export function Creature({ seed }: { seed: string }) {
  const traits = creatureTraits(seed);
  const top = CENTER_Y - traits.body.height / 2;
  return (
    <svg viewBox="0 0 64 64" aria-hidden focusable="false" className="size-full">
      <Ears traits={traits} top={top} />
      <Body traits={traits} />
      <Eyes traits={traits} />
      <Mouth traits={traits} />
      {traits.cheeks ? (
        <>
          <circle cx={CENTER_X - 13} cy={CENTER_Y + 5} r={3} fill={LIGHT} fillOpacity={0.25} />
          <circle cx={CENTER_X + 13} cy={CENTER_Y + 5} r={3} fill={LIGHT} fillOpacity={0.25} />
        </>
      ) : null}
    </svg>
  );
}
