import { createElement, type ComponentPropsWithoutRef, type CSSProperties } from 'react';

type GlassElement = 'div' | 'section' | 'nav' | 'ul' | 'li' | 'form' | 'button';
type CleanGlassProps<Tag extends GlassElement> = ComponentPropsWithoutRef<Tag> & {
  as?: Tag;
  radius?: number;
};

export function CleanGlass<Tag extends GlassElement = 'div'>({
  as, radius, className = '', style, children, ...props
}: CleanGlassProps<Tag>) {
  return createElement(as ?? 'div', {
    ...props,
    className: `clean-glass ${className}`,
    style: radius === undefined ? style : { ...style, '--glass-radius': `${radius}px` } as CSSProperties,
  }, children);
}
