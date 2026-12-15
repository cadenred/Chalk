/** Shown the instant a link is tapped, until the next page is ready, so a tap never looks ignored. */
export default function Loading() {
  return <div className="route-wait" role="status" aria-label="Loading"><span className="dots"><i /><i /><i /></span></div>;
}
