import { formatPrice, formatChange } from "../../../shared/lib/format.js";

export default function MarketStrip({ contracts, selectedId, openContract }) {
  return (
    <section className="market-strip" aria-label="重点合约行情">
      {contracts.map((contract) => (
        <button
          key={contract.id}
          className={`market-card ${selectedId === contract.id ? "chosen" : ""}`}
          onClick={() => openContract(contract.id)}
          aria-pressed={selectedId === contract.id}
          title={`${contract.name} ${contract.code}`}
        >
          <div className="market-card-top">
            <span>{contract.name}</span>
            <small>{contract.code}</small>
          </div>
          <div className="market-card-body">
            <strong className="quote-number">
              {formatPrice(contract.price, contract.decimals)}
            </strong>
            <span
              className={`change ${contract.change > 0 ? "up" : "down"}`}
              title="较昨结"
            >
              {formatChange(contract.change)}
            </span>
          </div>
        </button>
      ))}
    </section>
  );
}
