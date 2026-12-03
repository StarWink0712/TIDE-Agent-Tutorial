import { useState } from "react";
import Modal from "../../../shared/ui/Modal.jsx";
import Icon from "../../../shared/ui/Icon.jsx";
import { useLocalConfig } from "../../../shared/lib/LocalConfig";
import { moveItem } from "../../../shared/lib/configValidation";
import { useMarketWorkspace } from "../model/MarketWorkspaceContext";
import {
  defaultColumns,
  quoteColumnDefinitions,
} from "../model/workspaceConfig";
export default function QuoteColumnEditor({ close }) {
  const market = useMarketWorkspace();
  const storage = useLocalConfig();
  const [columns, setColumns] = useState(market.config.columns);
  return (
    <Modal title="报价列设置" close={close} closeLabel="关闭列设置">
      <p className="market-column-fixed">合约、交易所和自选操作固定显示。</p>
      <div className="market-column-list">
        {columns.map((column, index) => (
          <div className="market-column-row" key={column.key}>
            <label>
              <input
                type="checkbox"
                checked={column.visible}
                disabled={
                  column.visible &&
                  columns.filter((item) => item.visible).length === 1
                }
                onChange={() =>
                  setColumns((current) =>
                    current.map((item) =>
                      item.key === column.key
                        ? { ...item, visible: !item.visible }
                        : item,
                    ),
                  )
                }
              />
              {
                quoteColumnDefinitions.find(({ key }) => key === column.key)
                  .label
              }
            </label>
            <button
              className="icon-button"
              disabled={index === 0}
              aria-label={`上移列 ${quoteColumnDefinitions.find(({ key }) => key === column.key).label}`}
              onClick={() => setColumns(moveItem(columns, index, index - 1))}
            >
              <Icon name="down" size={14} className="market-move-up" />
            </button>
            <button
              className="icon-button"
              disabled={index === columns.length - 1}
              aria-label={`下移列 ${quoteColumnDefinitions.find(({ key }) => key === column.key).label}`}
              onClick={() => setColumns(moveItem(columns, index, index + 1))}
            >
              <Icon name="down" size={14} />
            </button>
          </div>
        ))}
      </div>
      {storage.error && (
        <p role="alert" className="intelligence-error">
          {storage.error}
        </p>
      )}
      <div className="modal-footer">
        <button
          className="text-button"
          onClick={() => setColumns(defaultColumns)}
        >
          恢复默认列
        </button>
        <button
          className="button primary"
          onClick={async () => {
            if (
              await market.updateConfig((current) => ({ ...current, columns }))
            )
              close();
          }}
        >
          应用列设置
        </button>
      </div>
    </Modal>
  );
}
