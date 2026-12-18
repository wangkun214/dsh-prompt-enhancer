# Prompt enhancer · 增强提示词

A DeepSeek Harness (DSH) plugin that adds an **增强 / Enhance** button beside the model selector in the composer. Click it and the current draft is rewritten by the session's selected model into a clearer, more specific prompt, then written back into the input box. A one-click **撤销 / Undo** restores your original text.

![Enhance button beside the model selector](screenshot.png)

## 功能

- **模型选择器旁的「增强」按钮**：草稿为空或消息正在发送时按钮置灰。
- **用当前会话的模型改写**：沿用当前会话所选的模型（取不到时退回默认模型）与推理强度；每次点击多一次辅助模型请求，不会在聊天记录里新增消息。
- **保留原意**：保留你的语言、语气与所有具体信息（路径、数字、报错原文、代码块原样保留）；不编造需求，有歧义的地方写成一句澄清问句。
- **一键撤销**：改写结果写入输入框后，按钮旁出现「撤销」，点一下还原原文。
- **以你的编辑为准**：改写期间如果你继续编辑草稿，结果会被丢弃并提示「草稿已改动，结果未应用」。
- **状态反馈**：增强中显示「增强中…」；空草稿、超长、无可用模型、超时、模型失败等都有中文提示，不会卡住输入框。
- 中英文界面（跟随 DSH 语言）。

## 安装

在 DSH 的「插件 → 发现」里搜索，或直接用命令行：

```sh
# 从 GitHub 安装
dsh plugin --profile desktop add github:wangkun214/dsh-prompt-enhancer
```

安装后新开一个会话（或重启 DSH）即可在输入框工具行看到「增强」按钮。

> 包名 `dsh-prompt-enhancer` 在 npm 上属于另一位作者，因此这里只从 GitHub 分发。

## 使用

1. 在输入框里写下草稿（可以很粗糙）。
2. 点模型选择器左边的 **✨ 增强**。
3. 等待片刻，改写后的提示词替换进输入框；满意就直接发送，不满意点 **撤销** 或继续手动改。

## 数据与权限

- 插件在宿主进程里注册一个回环路由 `POST /dsh-prompt-enhancer/enhance`，接收 `{ sessionId, text }`，返回 `{ ok, text, model }`；没有额外的外发请求，没有遥测，不读写你的文件。
- 改写调用走 DSH 自己的模型通道（`ctx.llm`），费用与一次普通对话消息相同。
- 草稿最长 16000 字符；请求超时 60 秒；同一时间只允许一个改写请求。

## 开发

```sh
node --test test/plugin.test.mjs
```

结构：

- `index.js`：宿主半部（路由 + 提示词 + 调用 `ctx.llm`）。
- `client.js`：浏览器半部（注册 `conversation.input.right` 槽位，按钮、撤销、状态）。
- `cordis.patch.yml`：DSH bundle 补丁。
- `locale/*.json`：插件市场展示用的中英文文案。
- `test/plugin.test.mjs`：7 个 node:test 用例。

## License

MIT
