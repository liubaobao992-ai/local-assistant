---
name: 本地助手
description: 在本机说出目标，核对分工后逐步完成。
colors:
  jade: '#106c5d'
  jade-dark: '#7bd9b9'
  ivy: '#0d594e'
  ivy-dark: '#9ce7ce'
  rail: '#103d37'
  rail-dark: '#0b302d'
  rail-ink: '#d5eae4'
  rail-selected: '#a9ecd2'
  rail-print: '#103c34'
  paper: '#f8f8f3'
  paper-dark: '#151d1c'
  sheet: '#ffffff'
  sheet-dark: '#1e2a28'
  ink: '#152d29'
  ink-dark: '#f1f6f1'
  graphite: '#52635f'
  graphite-dark: '#b0c4be'
typography:
  display:
    fontSize: 38px
    fontWeight: 630
    lineHeight: 1.3
  display-narrow:
    fontSize: 24px
    fontWeight: 630
    lineHeight: 1.3
  section:
    fontSize: 20px
    fontWeight: 630
  example:
    fontSize: 18px
    lineHeight: 1.7
  subhead:
    fontSize: 16px
  introduction:
    fontSize: 15px
  note:
    fontSize: 13px
    lineHeight: 1.55
  title:
    fontSize: 1.25em
    fontWeight: 610
    lineHeight: 1.48
  body:
    fontSize: clamp(14px,var(--chat-font-size,14px),28px)
    lineHeight: 1.56
  input:
    fontSize: max(15px,var(--chat-font-size,15px))
    lineHeight: 1.68
  label:
    fontSize: 12px
    fontWeight: 500
    lineHeight: 17px
rounded:
  control: 8px
  field: 12px
  section: 16px
  panel: 20px
  large: 24px
spacing:
  gap: 6px
  field: 10px
  gutter: 16px
components:
  button-primary:
    padding: 6px 14px
    backgroundColor: '{colors.jade}'
    textColor: '{colors.paper}'
    rounded: '{rounded.control}'
  button-ghost:
    padding: 6px 10px
    textColor: '{colors.graphite}'
    rounded: '{rounded.control}'
  nav-start:
    padding: 7px 2px
    backgroundColor: '{colors.rail-selected}'
    textColor: '{colors.rail-print}'
    rounded: '{rounded.field}'
  composer:
    padding: 12px 13px 10px
    backgroundColor: '{colors.sheet}'
    textColor: '{colors.ink}'
    rounded: '{rounded.panel}'
    typography: '{typography.input}'
  step-number:
    size: 23px
    textColor: '{colors.jade}'
    rounded: '{rounded.control}'
  proposal:
    backgroundColor: '{colors.sheet}'
    textColor: '{colors.ink}'
    rounded: '{rounded.panel}'
    typography: '{typography.body}'
---

# Design System: 本地助手

## Overview

**Creative North Star: "玉色导航与暖纸桌面"**

折纸飞鸟标记任务入口。日常聊天用深松绿窄栏，完整工作区将同一组颜色放在顶栏。左侧显示项目和常用操作，中间的暖纸工作面留给对话、文件和终端。墨色正文靠左，石墨色说明跟在相关操作旁。

用户用自己的话描述目标。简单问题可以直接回答，多步任务先在原文上方列出成果和职责。确认前能改，运行时能查看当前步骤，完成后能检查过程、保存分工。

**Key Characteristics:**
- 日常导航将图标和中文名称上下排列，工作区顶栏将页面横排，项目工具靠左对齐。
- 输入框与分工单共用纸面、细边和圆角。
- 预览用方形序号，运行用圆形进度标记。

## Colors

### Primary
玉绿用于确认、发送和焦点，悬停时换深玉绿。步骤序号和「帮我分工」以玉绿淡染底面（11%）。

### Secondary
松绿导航配浅青字。当前入口用薄荷青底和墨绿字，键盘焦点用白色轮廓。

### Neutral
暖纸承托输入和预览纸面。细分隔线取墨色（14%）。深色主题使用对应的 dark 色值，导航保留独立的选中配色。

**The 操作与状态 Rule.** 玉绿标记可执行的主操作和当前步骤，配合动作文字或步骤名称。

## Typography

中文与拉丁文字沿用宿主字体设置。首页主标题从 24px 随窗宽放大到 38px。分区标题用 20px，示例文字用 18px，对话目录标题用 16px，首次引导用 15px，状态提示和次要操作用 13px。分工正文跟随聊天字号，成果标题按正文放大（1.25 倍）。输入文字保留舒展行距（1.68），导航标签紧凑（12px），步骤数字等宽。

**The 原文可查 Rule.** 审批命令保留等宽排版和空白，长行折行，详情允许滚动。

## Layout

日常导航宽（90px），窗口窄于 760px 时收至 80px，低于 595px 时隐藏鸟标。对话记录从导航旁展开。完整工作区保留项目树、文件、终端和原有标签。

工作区用 50px 高的横向顶栏放返回、常用页面、设置和「查找功能」。窗口高度低于 570px 时将顶栏收窄至 42px。顶栏随窗口和自定义项目数量调节，窄于 850px 时简化标签和图标。窗口宽度不超过 920px 时，打开右侧面板会暂时收起左栏。此时可以从顶栏收起面板，或引用当前文件。

项目侧栏上方可在「当前项目」和「项目与助手」之间切换。项目名下面按需显示分支，完整路径用 12px 只读文本，可换行、选中和复制。「已打开」区域有至少 144px 高度时，列表独立滚动并显示当前页面。空间更小时，整个侧栏共用一个滚动区域。

日常视图中的「管理团队」只在已启用团队的新任务页显示。自动拼出的长名称放在模型切换入口，姓名和顺序已经出现在提示行时，标题改用「固定分工」。自定义名称按原文显示。小窗仍可直接切回单聊。

分工单正文独立滚动，操作区贴底。容器窄于 550px 时职责移到角色下一行，窄于 380px 时常规操作排两列。运行进度容器窄于 35em 时改为纵列。

设置分为外观、本次对话、通知与权限、数据与关于。窗口宽度大于 714px 时分栏，分类用上下方向键切换。在 714px 及以下，分类排在内容上方，改用左右方向键。保留选中的分类，切换视图后仍可返回草稿。

## Elevation & Depth

输入框用两层浅影，聚焦时加薄荷色外圈（3px）。预览以柔和阴影从暖纸底上抬起。对话记录浮层的阴影更宽，表明它覆盖当前任务。

## Shapes

按钮小圆角（8px），导航项和发送按钮稍圆（12px），输入框与分工单共用大圆角（20px）。飞鸟的折线留在标识中。

## Components

- **工作区新对话**　上方用项目名和「切换项目」确认位置。输入框下固定显示「按我的需求分工」，后面三个操作由个人目录、普通文件夹或 Git 项目决定。按钮名称与输入后的提示一致，小窗口允许整项换行。
- **工作区查找**　按用途、名称和文件名搜索。选中项带底色和可见焦点，列表过长可以滚动。中文输入法选字期间保留按键，Esc 先清搜索再退出。
- **文件提问**　选中已保存的本机文本时显示「用这份文件提问」。切到新对话后先显示文件引用，保留原文件标签。未保存时提示先保存。
- **导航**　新任务与对话按当前场景高亮。悬停提亮底色，减少动态效果时关闭导航过渡。
- **可核对的提醒**　金额或时段有疑点时，直接指出具体数字或条件，旁边放「核对并修改」和关闭按钮。切换到无关段落时只显示选中的文字。窄窗仍保留关闭和定位操作。
- **输入**　空白时显示可更换的示例，开始输入后改为当前任务提示。工具与回答方式靠近原文，进入分工审核时隐藏重复发送入口。
- **分工单**　标题先写成果，下方按序号、角色、职责排列，末尾说明汇总人。主按钮「按此分工开始」与「调整分工」「直接回答」「取消」并列。
- **进度与结果**　当前步骤用实心圆和浅色外圈，已完成步骤用淡底。答复旁可查各步原稿，保存前可修改职责。报价金额靠右对齐，核对标记定位到可编辑副本。
- **选段编辑**　段落选择器靠近待发稿，已修改的段落保留状态标记。拖选正文后，答复下方出现「编辑选中内容」。仅带入这一段时隐藏全文切换，用「选中的文字」明确范围。没有依据的收费承诺优先展示核对入口，删除建议会写明涉及的短语。
- **指南**　每个条目先给入口路径，再给三步说明和可执行按钮。用左侧竖线和字重区分当前条目与悬停条目。小窗改为列表和正文两级，返回保留选择。

## Do's and Don'ts

### Do:
- Do 保留输入、权限、停止和审批的原生交互，中文选字期间不提交。
- Do 将异常、待确认项和中断位置留在可见区域。

### Don't:
- Don't 用省略号截断审批命令、文件清单或路径。
- Don't 将预览、保存分工或再次选用视为执行确认。
