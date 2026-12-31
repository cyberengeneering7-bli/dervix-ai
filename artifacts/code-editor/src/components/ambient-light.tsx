/** Soft moving colour behind the glass layers. Sits at z-0, never blocks touches. */
export function AmbientLight() {
  return (
    <div className="ambient" aria-hidden="true">
      <span className="ambient-blob a" />
      <span className="ambient-blob b" />
      <span className="ambient-blob c" />
    </div>
  );
}
