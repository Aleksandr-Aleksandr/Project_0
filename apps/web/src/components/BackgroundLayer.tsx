function TextureLayer() {
  return <div className="texture-layer" />;
}

/** Постоянные декоративные слои за интерфейсом и вне дерева маршрутов. */
export function BackgroundLayer() {
  return (
    <div className="background-layer" aria-hidden="true">
      <TextureLayer />
    </div>
  );
}
