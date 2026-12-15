# Product Explorer · Autonomous Development Mode

- 用中文沟通，保留英文技术术语，必要代码注释使用英文。阅读 Git 状态、README、docs 和相关代码后按依赖关系连续推进，保护用户已有改动。
- 自行实现、调试并验证常规功能。合理可逆的决策写入 docs/DECISIONS.md。重大架构变更、付费、外部授权、敏感信息、破坏性操作或无法解决的阻塞才询问用户。
- 维持 TypeScript strict，避免 any、不必要的断言及过早抽象。关注输入校验、鉴权、错误处理、可访问性和可维护性。不擅自升级既有主要依赖。
- 每阶段运行适用的类型检查、lint、测试、生产构建及依赖审计。真实记录失败、未运行范围和环境限制，禁止隐藏错误或用占位实现声称完成。
- 同步 docs 下 DEVELOPMENT、ARCHITECTURE、ROADMAP、PROGRESS。新学习要点集中写入 LEARNING.md，保留 study.md 历史。大型阶段可用简洁 Mermaid 说明数据流。
- 不提交秘密、凭据、Token 或用户数据。未经明确许可不 commit、push、重置 Git、部署付费服务或执行真实支付。提供 Conventional Commit 建议。
