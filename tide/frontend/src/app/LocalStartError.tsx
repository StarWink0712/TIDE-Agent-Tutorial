export default function LocalStartError({ message }: { message: string }) {
  return (
    <main className="local-start-error">
      <section className="panel">
        <h1>无法打开 TIDE</h1>
        <p role="alert">{message}</p>
        <p>
          在终端运行 <code>tide open</code> 重新打开。
        </p>
        <button
          className="button secondary"
          onClick={() => window.location.reload()}
        >
          重新连接
        </button>
      </section>
    </main>
  );
}
