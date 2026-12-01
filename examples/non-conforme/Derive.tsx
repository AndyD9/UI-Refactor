// Exemple volontairement non conforme (JSX).
const ACCENT = '#7c3aed';

export function Derive({ onOpen }: { onOpen: () => void }) {
  return (
    <div onClick={() => onOpen()} style={{ padding: 10, color: 'rgb(20, 20, 20)', opacity: 0.9 }}>
      <img src="/hero.png" />
      <span className="mt-[13px] bg-[#fafafa] text-sm" tabIndex={3}>
        Ouvrir
      </span>
    </div>
  );
}
