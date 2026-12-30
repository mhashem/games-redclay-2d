// The camera looks at the game exactly from the side. A place is (s along the road, y up); there is no depth.
/** s, h: what the camera looks at. zoom: pixels per metre. w, H: size of the picture. cx, cy: where on the screen the look point sits. */
export interface Lens { s: number; h: number; zoom: number; w: number; H: number; cx: number; cy: number }
export const X = (c: Lens, s: number): number => (s - c.s) * c.zoom + c.cx;
export const Y = (c: Lens, y: number): number => c.cy - (y - c.h) * c.zoom;
