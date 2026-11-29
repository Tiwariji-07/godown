/** Shows at once while a page loads on a slow network, so a tap never feels lost. */
export default function Loading() {
  return (
    <div className="skeleton" aria-busy="true" aria-label="…">
      <div style={{ height: 32, width: "60%" }} />
      <div style={{ height: 76 }} />
      <div style={{ height: 88 }} />
      <div style={{ height: 88 }} />
      <div style={{ height: 88 }} />
    </div>
  );
}
