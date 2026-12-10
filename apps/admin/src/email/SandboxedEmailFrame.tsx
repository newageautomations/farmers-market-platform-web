/**
 * A server-rendered email shown in an isolated frame: `sandbox=""` gives it no scripts, forms,
 * popups or same-origin access, and the HTML reaches it only through srcdoc. Extracted from the
 * campaign Review step so the Assistant approval card shows emails the same way. The sandbox is
 * fixed on purpose; the template editor keeps its own frame because it needs same-origin access
 * to keep the scroll position across refreshes. Size the frame with the caller's class.
 */
export function SandboxedEmailFrame({
  html,
  title,
  className,
}: {
  html: string;
  title: string;
  className?: string;
}) {
  return (
    <iframe
      className={className}
      title={title}
      sandbox=""
      referrerPolicy="no-referrer"
      srcDoc={html}
    />
  );
}
