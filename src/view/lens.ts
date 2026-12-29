// The camera: from the truck's right side, 8 degrees above level. A place in the game is (s along the road, y up, l across
// the road, + towards the viewer). Everything on screen goes through the same two numbers, so nothing can drift apart.
export const TILT = 8 * Math.PI / 180, UP = Math.cos(TILT), NEAR = Math.sin(TILT);
/** s, h: what the camera looks at. zoom: pixels per metre. w, H: size of the picture. cx, cy: where on the screen the look point sits. */
export interface Lens { s: number; h: number; zoom: number; w: number; H: number; cx: number; cy: number }
/** Height on the picture plane, metres. */
export const flat = (y: number, l: number): number => y * UP - l * NEAR;
export const X = (c: Lens, s: number): number => (s - c.s) * c.zoom + c.cx;
export const Y = (c: Lens, y: number, l: number): number => c.cy - (flat(y, l) - c.h) * c.zoom;
