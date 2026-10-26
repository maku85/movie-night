"use client";

import { Check, Dices } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { MemberAvatar } from "@/components/ui/member-avatar";
import { AVATAR_COLORS, type AvatarColor, avatarClass } from "@/lib/avatar-colors";
import { randomCreatureSeed } from "@/lib/avatar-creature";
import { cn } from "@/lib/utils";
import { updateAvatarAction } from "./actions";

const COLORS: readonly { id: AvatarColor | null; label: string }[] = [
  { id: null, label: "Colore del gruppo" },
  ...AVATAR_COLORS.map(({ id, label }) => ({ id, label })),
];

const CANDIDATES = 7;

const choice =
  "has-focus-visible:ring-ring has-checked:ring-foreground relative flex cursor-pointer items-center justify-center rounded-full ring-2 ring-transparent ring-offset-2 ring-offset-[var(--card)] has-focus-visible:ring-2";

/** Picks the colour and the creature (or the initials) of the person's avatar, the same in every group. */
export function AvatarForm({
  name,
  color,
  creature,
}: {
  name: string;
  color: string | null;
  creature: string | null;
}) {
  const router = useRouter();
  const [selectedColor, setSelectedColor] = useState<string | null>(color);
  const [selectedCreature, setSelectedCreature] = useState<string | null>(creature);
  // Drawn in the browser after the page loads, so the server and the browser agree on the markup.
  const [candidates, setCandidates] = useState<string[]>([]);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function shuffle() {
    setCandidates(Array.from({ length: CANDIDATES }, randomCreatureSeed));
  }
  useEffect(shuffle, []);

  // The saved creature stays among the options even after shuffling.
  const creatures =
    creature && !candidates.includes(creature) ? [creature, ...candidates] : candidates;

  function save() {
    setServerError(null);
    startTransition(async () => {
      const result = await updateAvatarAction({
        avatarColor: selectedColor,
        avatarCreature: selectedCreature,
      });
      if (result?.error) {
        setServerError(result.error);
        return;
      }
      toast.success("Avatar salvato");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <FormError message={serverError} />
      <div className="flex items-center gap-4">
        <MemberAvatar name={name} color={selectedColor} creature={selectedCreature} size="lg" />
        <p className="text-muted-foreground text-sm">Così ti vedono gli altri.</p>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm">Colore</legend>
        <div className="flex flex-wrap gap-2">
          {COLORS.map((option) => (
            <label
              key={option.id ?? "group"}
              title={option.label}
              className={cn(choice, "size-11")}
            >
              <input
                type="radio"
                name="avatarColor"
                aria-label={option.label}
                checked={selectedColor === option.id}
                onChange={() => setSelectedColor(option.id)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  "flex size-full items-center justify-center rounded-full",
                  avatarClass(option.id),
                )}
              >
                {selectedColor === option.id ? <Check className="size-5" /> : null}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-1.5 text-sm">Creatura</legend>
        <div className="flex flex-wrap items-center gap-3">
          <label title="Le tue iniziali" className={cn(choice, "size-14")}>
            <input
              type="radio"
              name="avatarCreature"
              aria-label="Le tue iniziali"
              checked={selectedCreature === null}
              onChange={() => setSelectedCreature(null)}
              className="sr-only"
            />
            <MemberAvatar name={name} color={selectedColor} size="lg" />
          </label>
          {creatures.map((seed, index) => (
            <label key={seed} className={cn(choice, "size-14")}>
              <input
                type="radio"
                name="avatarCreature"
                aria-label={`Creatura ${index + 1}`}
                checked={selectedCreature === seed}
                onChange={() => setSelectedCreature(seed)}
                className="sr-only"
              />
              <MemberAvatar name={name} color={selectedColor} creature={seed} size="lg" />
            </label>
          ))}
        </div>
        <Button type="button" variant="outline" onClick={shuffle} className="mt-3">
          <Dices aria-hidden />
          Altre creature
        </Button>
      </fieldset>

      <Button
        type="button"
        onClick={save}
        pending={pending}
        disabled={selectedColor === color && selectedCreature === creature}
        className="w-full sm:w-auto"
      >
        Salva
      </Button>
    </div>
  );
}
