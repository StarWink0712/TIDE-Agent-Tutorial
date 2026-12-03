# TIDE 前端

React + TypeScript/JavaScript + Vite，使用 ECharts 绘图、Streamdown 渲染回复。面向电脑端，提供浅色和深色主题。

## 开发

需要 Node.js 24.15.0 或更高的 24.x 版本。在本目录执行：

```bash
npm ci
npm run dev
```

Vite 使用 `http://127.0.0.1:5173`，API 代理到 `127.0.0.1:8765`。需同时以 `--dev` 启动业务服务，并使用本地启动器建立浏览器会话。只查看独立界面可使用 `agent-preview.html` 开发入口；该入口不连接真实模型和行情。

完整安装、统一启动见 [项目 README](../README.md)。正式安装包内嵌 `npm run build` 生成的静态文件，不启动 Vite。

## 代码组织

- `src/app/`：路由、状态装配、生产接口适配与应用外壳。
- `src/features/`：行情、图表、助手、设置、交易等业务模块。
- `src/shared/`：公共 UI、格式化、基础样式和共享数据契约。
- `src/mocks/`：独立预览及测试数据，不由业务模块直接导入。

状态和公共数据契约使用 TypeScript，保留的 JSX 通过 ESLint 和测试检查。生产数据经过 API 适配层；行情、自选、对话和内容分别由所属服务管理。

## 检查与构建

```bash
npm run lint
npm run typecheck
npm test -- src/features/assistant/model/content.test.ts
npm run build
```

测试路径按改动选择。`npm run check` 执行全量检查，只在需要全项目验收时使用。
