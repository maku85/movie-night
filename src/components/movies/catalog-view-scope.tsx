import { CATALOG_SCOPE_ID, CATALOG_VIEW_KEY } from "./catalog-view";

// Runs while the page is being parsed, before the results below it are painted.
const RESTORE_VIEW = `try{if(localStorage.getItem(${JSON.stringify(CATALOG_VIEW_KEY)})==="list"){document.currentScript.parentElement.setAttribute("data-catalog-view","list")}}catch(e){}`;

/**
 * Wraps the results and carries the chosen view in `data-catalog-view`. Sent as a grid; the script
 * switches it to a list at once when the browser has that saved, so a reload does not flash.
 * `suppressHydrationWarning` is for that attribute, which the script changes before React looks.
 */
export function CatalogViewScope({
  nonce,
  children,
}: {
  /** The CSP allows only scripts that carry the request's nonce (set in src/proxy.ts). */
  nonce?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      id={CATALOG_SCOPE_ID}
      data-catalog-view="grid"
      className="group/catalog"
      suppressHydrationWarning
    >
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a constant script, no user input */}
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: RESTORE_VIEW }} />
      {children}
    </div>
  );
}
