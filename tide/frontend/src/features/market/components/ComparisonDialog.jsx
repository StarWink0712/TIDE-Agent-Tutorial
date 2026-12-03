import Modal from "../../../shared/ui/Modal.jsx";
import ContractComparison from "./ContractComparison.jsx";

export default function ComparisonDialog({
  close,
  openRangeResearch,
  ...props
}) {
  return (
    <Modal
      title="多合约对比"
      close={close}
      className="comparison-dialog"
      eyebrow="COMPARE / SAME TIME, DIFFERENT CONTRACTS"
      closeLabel="关闭合约对比"
    >
      <ContractComparison
        {...props}
        openRangeResearch={(...args) => {
          close();
          openRangeResearch(...args);
        }}
      />
    </Modal>
  );
}
