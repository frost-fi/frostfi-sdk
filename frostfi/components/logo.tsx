// The FrostFi mark: Lofi's head beside the name in outlined Gluten lettering.

export function LofiHead({ size = 40, className }: { size?: number; className?: string }) {
  return <img src="/brand/lofi-head.webp" alt="" width={size} height={size} className={className} />;
}

export function Logo({ size = 46 }: { size?: number }) {
  return (
    <span className="brand">
      <LofiHead size={size} />
      <span className="inked">FrostFi</span>
    </span>
  );
}
