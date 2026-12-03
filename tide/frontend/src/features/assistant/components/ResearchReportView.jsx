import Icon from "../../../shared/ui/Icon.jsx";

export default function ResearchReportView({
  context,
  report,
  locateEvidence,
  selectedSkills = [],
}) {
  return (
    <>
      {selectedSkills.length > 0 && (
        <details className="skill-version-snapshot">
          <summary>生成时选择的 Skill · {selectedSkills.length}</summary>
          <p>量价统计未执行这些 Skill。</p>
          {selectedSkills.map((skill) => (
            <p key={skill.id}>
              {skill.name} · {skill.version} · 修订 {skill.revision}
              {skill.commit && ` · ${skill.commit}`}
            </p>
          ))}
        </details>
      )}
      <section className="research-result" aria-label="统计分析结果">
        <h3>区间表现</h3>
        <div className="research-metrics">
          {report.metrics.map((metric) => (
            <div key={metric.label}>
              <span>{metric.label}</span>
              <strong>{metric.value}</strong>
            </div>
          ))}
        </div>
        <p>{report.summary}</p>
      </section>
      <section className="research-evidence" aria-label="分析数据依据">
        {report.evidence.map((evidence) => (
          <article key={evidence.id}>
            <h4>{evidence.title}</h4>
            <p>{evidence.detail}</p>
            <button
              className="text-button"
              onClick={() => locateEvidence(context, evidence)}
              aria-label={`在图表中查看${evidence.title}`}
            >
              <Icon name="chart" size={14} />
              在图表中查看
              <Icon name="arrow" size={12} />
            </button>
          </article>
        ))}
      </section>
      <details className="research-missing">
        <summary>数据范围</summary>
        <p>{report.missing}</p>
      </details>
    </>
  );
}
