import Icon from "../shared/ui/Icon.jsx";
import Modal from "../shared/ui/Modal.jsx";
export default function AboutDialog({ close }) {
  return (
    <Modal title="使用帮助" close={close}>
      <p className="modal-description about-description">
        在工作台筛选合约，在看盘页查看图表，在交易页核对委托，在账户页管理连接与记录。无需注册
        TIDE 账号。
      </p>
      <div className="about-features">
        <span>
          <Icon name="check" />
          市场筛选、报价排行与自选管理
        </span>
        <span>
          <Icon name="check" />
          周期切换、技术指标与联动副图
        </span>
        <span>
          <Icon name="check" />
          盘口、Tick 明细、合约资料与交易时段
        </span>
        <span>
          <Icon name="check" />
          账户配置、下单与撤单预览、资金及交易记录
        </span>
      </div>
      <p className="modal-description">
        自选分组、对比组合、图表和显示偏好保存在当前浏览器，可在“工作区与备份”中导出。常用筛选单独保存；研究记录、能力说明和模型配置在刷新后清空。
        当前行情使用模拟数据，助手提供量价统计和指标说明，模型服务未连接。
        交易账户尚未连接，委托预览不报单也不撮合；交易密码不保存。
      </p>
      <div className="modal-footer">
        <span>TIDE</span>
        <button className="button primary" onClick={close}>
          开始浏览
        </button>
      </div>
    </Modal>
  );
}
