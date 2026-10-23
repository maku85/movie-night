/** The moon and play mark of the favicon, drawn with the current text colour. */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="44 62 360 388" fill="currentColor" className={className}>
      <path
        d="M393 124.4A190 190 0 1 0 393 387.6A150 150 0 1 1 393 124.4z"
        transform="translate(-14 0)"
      />
      <path stroke="currentColor" strokeWidth="24" strokeLinejoin="round" d="M286 200v112l96-56z" />
    </svg>
  );
}
