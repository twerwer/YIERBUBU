# 双人陪伴版发布指南

本分支的发布仓库为 [twerwer/YIERBUBU](https://github.com/twerwer/YIERBUBU)。上游版本、标签和更新源由原作者独立维护。

1. 同步修改 `package.json`、`package-lock.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock` 和 `src-tauri/tauri.conf.json` 的应用版本，更新 [发布说明](release-notes.md)。
2. 在干净的检出目录执行 `npm ci`、`npm test`、`npm run build` 和 `npm run demo:scenes`。检查生成的 HTML 可以离线播放并交换发起方。用 `npm run tauri:build` 构建当前平台的安装包。
3. 检查 `git remote -v` 和待提交文件。不要提交配对数据、私钥、运维日志、个人配置或本地安装包。提交源码并在该提交上创建对应的 `vX.Y.Z` 标签，推送到本分支的 GitHub 仓库。
4. 查看 [GitHub Actions](https://github.com/twerwer/YIERBUBU/actions)。[桌面发布流程](../.github/workflows/release.yml) 发布离线演示、Windows 和 macOS 安装包。[Ubuntu 流程](../.github/workflows/linux.yml) 会在安装验证后附加 Debian 包。对照版本、架构和 SHA256 文件检查发布页附件。
5. GitHub 发布与配对服务部署互相独立。若协议有变更，按 [服务端说明](../server/README.md) 单独安排部署。

## 应用内更新

GitHub Release 中的安装包可以手动下载。应用内更新还要求与客户端公钥匹配的签名和更新清单。未配置签名时不要发布更新清单。

将已签名的产物及对应的 `.sig` 文件放入单独的目录，运行 `node scripts/generate-updater-manifests.mjs --dir <产物目录>` 生成本仓库的 `latest.json`。核对文件名、签名和下载地址后再单独上传。私钥及密码仅保存在受保护的签名环境中。

客户端优先检查配置的自托管更新地址，再尝试本仓库 GitHub Release 中的清单。生成自托管清单需显式指定 `--base-url`。没有配置 GitCode 镜像时无需生成 GitCode 清单。
