import { Leaf, Lock, MessageSquare, Truck } from "lucide-react";
import { CART_COPY as T } from "../content/cart";

const trustItems = [
  { key: "secure", label: "Secure pay", Icon: Lock },
  { key: "genuine", label: "Genuine products", Icon: Leaf },
  { key: "support", label: "Easy support", Icon: MessageSquare },
];

export function CartTrust() {
  return (
    <ul className="cp-trust" aria-label="Shopping assurances">
      {trustItems.map(({ key, label, Icon }) => (
        <li key={key} className="cp-trust__item">
          <span className={"cp-trust__icon cp-trust__icon--" + key} aria-hidden="true">
            <Icon size={17} />
          </span>
          <span>{label}</span>
        </li>
      ))}
    </ul>
  );
}

export function CartDeliveryProgress({ breakdown, formatMoney, compact = false }) {
  const minimum = breakdown.freeDeliveryMinimum;
  if (!(minimum > 0)) return null;
  const unlocked = breakdown.freeDelivery;
  return (
    <div
      className={
        "cp-delivery" +
        (unlocked ? " is-unlocked" : "") +
        (compact ? " cp-delivery--compact" : "")
      }
    >
      <div className="cp-delivery__body">
        <span className="cp-delivery__icon" aria-hidden="true">
          <Truck size={20} />
        </span>
        <div className="cp-delivery__content">
          <p className="cp-delivery__title">
            {unlocked ? (
              <>You have <strong>Free delivery</strong></>
            ) : (
              <>
                {T.addMoreFree(formatMoney(breakdown.deliveryRemaining))}{" "}
                <strong>Free delivery</strong>
              </>
            )}
          </p>
          <div
            className="cp-delivery__track"
            role="progressbar"
            aria-label="Progress towards free delivery"
            aria-valuemin={0}
            aria-valuemax={minimum}
            aria-valuenow={Math.min(minimum, Math.max(0, breakdown.deliveryEligibleAmount))}
          >
            <span style={{ width: breakdown.deliveryPercent + "%" }} />
          </div>
          {!compact ? (
            <p className="cp-delivery__meta">
              {formatMoney(breakdown.deliveryEligibleAmount)} / {formatMoney(minimum)}
              {" · "}
              Free delivery on orders of {formatMoney(minimum)} or more
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
