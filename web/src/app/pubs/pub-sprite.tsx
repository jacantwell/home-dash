import { type SpriteName, spriteSvg } from "@/lib/pub-sprites";

export function PubSpriteIcon({ name, size }: { name: SpriteName; size: number }) {
  return (
    <span
      className="pubs-sprite"
      style={{ width: size, height: size }}
      aria-hidden
      // Built only from our own pixel grids, never user text.
      dangerouslySetInnerHTML={{ __html: spriteSvg(name) }}
    />
  );
}
