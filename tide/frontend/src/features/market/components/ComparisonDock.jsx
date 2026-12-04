import Icon from "../../../shared/ui/Icon.jsx";
export default function ComparisonDock({
  comparisonIds,
  compared,
  toggleComparison,
  clear,
  open,
  createBoard,
  askAssistant,
}) {
  return (
    <div className="comparison-dock" aria-label="已选对比合约">
      <div>
        <span className="comparison-dock-label">已选对比</span>
        <strong>{comparisonIds.length} / 4 个合约</strong>
      </div>
      <div className="comparison-chips">
        {compared.map((contract) => (
          <span key={contract.id}>
            {contract.name} {contract.code}
            <button
              aria-label={`移除对比 ${contract.code}`}
              onClick={() => toggleComparison(contract.id)}
            >
              <Icon name="close" size={12} />
            </button>
          </span>
        ))}
      </div>
      <button className="text-button" onClick={clear}>
        清空
      </button>
      {createBoard && (
        <button className="button secondary" onClick={createBoard}>
          <Icon name="grid" size={14} />
          建看板
        </button>
      )}
      {askAssistant && (
        <button className="button secondary" onClick={askAssistant}>
          <Icon name="agent" size={14} />
          问助手
        </button>
      )}
      <button
        className="button primary"
        disabled={comparisonIds.length < 2}
        onClick={open}
      >
        对比分析
      </button>
    </div>
  );
}
