// How the products in the price list turn. The studio films it and the page plays it.
export const TURNING = ['wash', 'serum', 'sunscreen', 'toner', 'cream', 'gift'] as const;
export type Turning = (typeof TURNING)[number];

export const TURN_FRAMES = 61;
export const TURN_ANGLE = 60; // Degrees to each side, so the label never leaves the view.
export const TURN_SIZE = { width: 400, height: 480 };
