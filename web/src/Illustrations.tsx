// The pictures on the dashboard: one drawing per call reason, and the products themselves.

const PRODUCTS: Record<string, string> = {
  'ORD-101': 'serum',
  'ORD-102': 'sunscreen',
  'ORD-103': 'wash',
  'ORD-104': 'cream',
  'ORD-105': 'gift',
  'ORD-106': 'toner',
};

const picture = (product: string) => `/pictures/spin/${product}-0.webp`;

const PARCEL = 'M4 9.5 16 4l12 5.5v13L16 28 4 22.5zM4 9.5 16 15l12-5.5M16 15v13';
const REASONS: Record<string, string> = {
  CANCEL_ORDER: 'M4 9.5 16 4l12 5.5V16M4 9.5 16 15l12-5.5M16 15v13M16 28 4 22.5v-13M21 20l7 7M28 20l-7 7',
  TRACK_ORDER: 'M2 8h16v14H2zM18 13h6l5 5v4H18M8 25.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6M23 25.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  RETURN_ORDER: 'M11 6 4 13l7 7M4 13h15a8 8 0 0 1 0 14h-7',
  REPORT_DAMAGE: 'M12 3h8v6h-8zM12 9c-4 2-5 4-5 7v12h18V16c0-3-1-5-5-7M17 13l-4 5h6l-4 6',
  POLICY_QUESTION: 'M7 3h13l6 6v20H7zM20 3v6h6M12 15h9M12 20h9M12 25h5',
  TALK_TO_HUMAN: 'M5 19v-3a11 11 0 0 1 22 0v3M5 18h4v8H5zM23 18h4v8h-4zM27 26c0 2-3 3-8 3',
};

export function ReasonPicture({ intent }: { intent: string }) {
  return (
    <svg className="reason-picture" viewBox="0 0 32 32" aria-hidden="true">
      <path d={REASONS[intent] ?? PARCEL} />
    </svg>
  );
}

// The product a call was about, or Aria's headset if no order came up.
export function CallPicture({ orderId }: { orderId: string | null }) {
  const product = orderId && PRODUCTS[orderId];
  return (
    <span className="call-picture">
      {product ? <img src={picture(product)} alt="" loading="lazy" /> : <ReasonPicture intent="TALK_TO_HUMAN" />}
    </span>
  );
}

export function Shelf() {
  return (
    <div className="shelf" aria-hidden="true">
      <svg viewBox="0 0 300 190">
        <path className="arch" d="M40 190V120a110 110 0 0 1 220 0v70z" />
        <path className="bubble" d="M196 14h82a12 12 0 0 1 12 12v32a12 12 0 0 1-12 12h-52l-16 15V70h-14a12 12 0 0 1-12-12V26a12 12 0 0 1 12-12z" />
        <path className="wave" d="M205 42v0M217 34v16M229 28v28M241 36v12M253 31v22M265 40v4" />
      </svg>
      {['toner', 'cream', 'serum'].map((product) => <img key={product} className={product} src={picture(product)} alt="" />)}
    </div>
  );
}
