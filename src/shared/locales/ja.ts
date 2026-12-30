/** Japanese, keyed by the English text the code passes to t(). */
export default {
  'Timed out': 'タイムアウト',
  'Waiting': '待機中',
  '1 agent is waiting on the main agent.':
    '1 個のエージェントがメインエージェントを待っています。',
  '1 agent working. Show it in the panel.':
    '1 個のエージェントが作業中です。パネルに表示します。',
  '1 agent · {tokens} tokens · {time} · agent time {agentTime}':
    '1 個のエージェント · {tokens} トークン · {time} · エージェント合計 {agentTime}',
  '{state} · {time} · 1 agent · {tokens} tokens':
    '{state} · {time} · 1 個のエージェント · {tokens} トークン',
  '{n}. {phase} · {finished} of {total} finished · {time}':
    '{n}. {phase} · {total} 個中 {finished} 個完了 · {time}',
  'Patches': 'パッチ',
  '· 1 file': '· 1 ファイル',
  '· {n} files': '· {n} ファイル',
  'Show all': 'すべて表示',
  '1 agent working': '1 個のエージェントが作業中',
  '1 worktree was kept. See the Agents tab for its path and reason.':
    '1 個のワークツリーを保持しました。エージェントタブでパスと理由を確認できます。',
  '{phase} · {team}': '{phase} · {team}',
  'It asked the main agent: “{question}”':
    'メインエージェントに質問しました：「{question}」',
  'It is waiting on the main agent.':
    'メインエージェントの回答を待っています。',
  'It ran out of time. What it wrote so far is below.':
    '時間切れになりました。それまでに書いた内容を以下に示します。',
  'It ran out of time.': '時間切れになりました。',
  'Failed after {time} at {tool}': '{time} 後に {tool} で失敗しました',
  '{adds} added · {dels} removed · 1 file · {branch}':
    '{adds} 行追加 · {dels} 行削除 · 1 ファイル · {branch}',
  'Queued · starts when a slot frees': '待機中 · 枠が空くと開始します',
  '1 agent stopped.': '1 個のエージェントが停止しました。',
  '{n} agents stopped.': '{n} 個のエージェントが停止しました。',
  'The one that finished kept its work.':
    '完了したエージェントの作業は保持されています。',
  'The {n} that finished kept their work.':
    '完了した {n} 個のエージェントの作業は保持されています。',
  '{key} · in the background': '{key} · バックグラウンド',
  '{agent} {label}, {role}, {state}, {activity}, {meta}':
    '{agent} {label}、{role}、{state}、{activity}、{meta}',
  '{agent} {label}, {role}, {state}, {activity}':
    '{agent} {label}、{role}、{state}、{activity}',
  'Now: waiting for 1 agent': '現在：1 個のエージェントを待機中',
  'Now: waiting for {n} agents': '現在：{n} 個のエージェントを待機中',
  'Now: using {tool}': '現在：{tool} を使用中',
  'Now: writing the answer': '現在：回答を作成中',
  'Now: working on it': '現在：作業中',
  'Now: reading {target}': '現在：{target} を読み込み中',
  'Now: editing {target}': '現在：{target} を編集中',
  'Now: writing {target}': '現在：{target} を書き込み中',
  'Now: running {target}': '現在：{target} を実行中',
  'Now: searching for {target}': '現在：{target} を検索中',
  'Now: finding {target}': '現在：{target} を探しています',
  'Now: listing {target}': '現在：{target} を一覧表示中',
  'Now: thinking': '現在：考え中',
  '{n} writer in its own worktree': '専用ワークツリーの書き手 {n} 個',
  '{n} writers in their own worktrees': '専用ワークツリーの書き手 {n} 個',
  '{n} writer': '書き手 {n} 個',
  '{n} writers': '書き手 {n} 個',
  '{n} reviewer': 'レビュアー {n} 個',
  '{n} reviewers': 'レビュアー {n} 個',
  '{n} scout': '調査役 {n} 個',
  '{n} scouts': '調査役 {n} 個',
  '{n} researcher': 'リサーチャー {n} 個',
  '{n} researchers': 'リサーチャー {n} 個',
  '{n} checker': 'チェッカー {n} 個',
  '{n} checkers': 'チェッカー {n} 個',
  "Not running · its result didn't arrive here":
    '実行されていません · 結果はここに届きませんでした',
  'The patch is not where subagents keep their files.':
    'パッチがサブエージェントのファイル保存場所にありません。',
  'Changes not captured: {reason}': '変更を取得できませんでした: {reason}',
  "the patch manifest isn't this agent's.":
    'パッチのマニフェストがこのエージェントのものではありません。',
  'the patch manifest is missing.': 'パッチのマニフェストがありません。',
  'Handoff exceeds the display limit':
    '引き継ぎファイルが表示上限を超えています',
  'Unknown child patch': '不明な子エージェントのパッチ',
  'Implementing': '実装中',
  'Reviewing': 'レビュー中',
  'Scouting': '調査中',
  'Checking': '確認中',
  'Researching': 'リサーチ中',
  'Consulting': '相談中',
  'Delegating': '委任中',
  'Needs you': '回答が必要',
  '1 session needs you': '1 件のセッションで回答が必要',
  '{n} sessions need you': '{n} 件のセッションで回答が必要',
  '1 session running': '1 件のセッションが実行中',
  '{n} sessions running': '{n} 件のセッションが実行中',
  'Active sessions': '進行中のセッション',
  '{n} waiting': '{n} 件が待機中',
  'Worktree kept': 'ワークツリーを保持',
  'The main agent is asking you something.':
    'メインエージェントからの質問があります。',
  '{n} agents are waiting on the main agent.':
    '{n} 個のエージェントがメインエージェントを待っています。',
  '{n} agents working. Show them in the panel.':
    '{n} 個のエージェントが作業中です。パネルに表示します。',
  'Waiting for {n} agents': '{n} 個のエージェントを待機中',
  'Writing the answer': '回答を作成中',
  '‹ All agents': '‹ すべてのエージェント',
  'Copy branch': 'ブランチをコピー',
  "Patch couldn't be captured: {error}":
    'パッチを取得できませんでした：{error}',
  'Binary file': 'バイナリファイル',
  'No changes': '変更なし',
  'About {label} ({agent}): ': '{label}（{agent}）について：',
  'Ask about this': 'これについて質問',
  "Don't apply the {label} patch: ": '{label} のパッチを適用しないでください：',
  "Don't apply this": 'これを適用しない',
  'Copy patch path': 'パッチのパスをコピー',
  '{state} · {time} · {n} agents · {tokens} tokens':
    '{state} · {time} · {n} 個のエージェント · {tokens} トークン',
  'Go to question': '質問へ移動',
  '{n}. {phase} · {agents} agents · {state}':
    '{n}. {phase} · {agents} 個のエージェント · {state}',
  'Subagents appear here when the main agent delegates work.':
    'メインエージェントが作業を委任すると、ここにサブエージェントが表示されます。',
  'Now: {activity}': '現在：{activity}',
  'A worktree was kept: {reason}': 'ワークツリーを保持しました：{reason}',
  "Clean up the kept worktree at {path} if it's no longer needed.":
    '不要になった場合は、{path} に保持されたワークツリーを片付けてください。',
  'Ask the agent to clean it up': 'エージェントに片付けを依頼',
  'Agents work at the same time, so their time adds up to more than the task took.':
    'エージェントは並行して作業するため、合計時間はタスクの経過時間を上回ります。',
  '{n} agents · {tokens} tokens · {time} · agent time {agentTime}':
    '{n} 個のエージェント · {tokens} トークン · {time} · エージェント合計 {agentTime}',
  'Default': 'デフォルト',
  'Orchestrator': 'オーケストレーター',
  'Work mode': '作業モード',
  'Use subagents when needed': '必要に応じてサブエージェントを使用',
  'Delegate tasks to subagents and review their work':
    'サブエージェントに作業を割り振り、結果を確認',
  'Works on the task itself, and uses subagents when it decides to.':
    '自らタスクを進め、必要に応じてサブエージェントを使います。',
  'Hands large tasks to subagents in the background: scouts that read, and one writer at a time that has your own words. Then checks the result here.':
    '大きなタスクをバックグラウンドのサブエージェントに任せます。読むだけのスカウトと、あなたの言葉をそのまま受け取る 1 つずつのライターです。結果はここで確認します。',
  "Describe the task. The agent splits it if it's large, or type / for commands":
    'タスクを説明してください。大きなタスクはエージェントが分割します。/ でコマンドを表示',
  'How new Code sessions start. Each session can change it in the message box.':
    '新しいコードセッションの開始方法です。各セッションのメッセージ欄で変更できます。',
  'New sessions start in': '新しいセッションの開始モード',
  '{title}, needs your answer': '{title}、回答が必要です',
  '{n} agents working': '{n} 個のエージェントが作業中',
  '{adds} added · {dels} removed · {files} files · {branch}':
    '{adds} 行追加 · {dels} 行削除 · {files} ファイル · {branch}',
  'Timed out after {time}': '{time} でタイムアウト',
  'Waiting on the main agent · {question}':
    'メインエージェントの回答待ち · {question}',
  'Waiting on the main agent': 'メインエージェントの回答待ち',
  'asks the main agent': 'メインエージェントに質問',
  'Answered': '回答済み',
  'Not answered': '未回答',
  "The main agent's reply": 'メインエージェントの回答',
  'Reported done': '完了と報告',
  'Finished': '終了',
  'Paused': '一時停止',
  'Done · changes not captured': '完了 · 変更を取得できませんでした',
  'Done · no changes': '完了 · 変更なし',
  'Writes in its own worktree': '専用のワークツリーで編集',
  'Writes in the project folder': 'プロジェクトフォルダーで編集',
  'Reads only': '読み取りのみ',
  '{phase} · {writers} writers, {readers} readers':
    '{phase} · 書き手 {writers} 個、読み手 {readers} 個',
  '{phase} · {finished} of {total} finished':
    '{phase} · {total} 個中 {finished} 個完了',
  '{n} waiting on the main agent': '{n} 個がメインエージェントの回答待ち',
  '{n} stopped': '{n} 個停止',
  'Not started': '未開始',
  'Show in the panel': 'パネルに表示',
  '{label}, {agent}, {role}, {activity}':
    '{label}、{agent}、{role}、{activity}',
  'One writer, in the project folder: there are uncommitted changes, and separate worktrees need a clean folder.':
    'プロジェクトフォルダーで1つのエージェントが編集します。未コミットの変更があり、独立したワークツリーにはクリーンなフォルダーが必要です。',
  'Not started: the project folder has uncommitted changes, and separate worktrees need a clean folder. The main agent will use one writer or ask you.':
    '未開始：プロジェクトフォルダーに未コミットの変更があり、独立したワークツリーにはクリーンなフォルダーが必要です。メインエージェントが書き手を1つにするか、あなたに確認します。',
  'The subagent budget ran out. Completed work is kept.':
    'サブエージェントの予算に達しました。完了した作業は保持されます。',
  '{n} worktrees were kept. See the Agents tab for their paths and reasons.':
    '{n} 個のワークツリーを保持しました。エージェントタブでパスと理由を確認できます。',
  'Show changes in the panel': '変更をパネルに表示',
  '+{adds} −{dels} · {n} file': '+{adds} −{dels} · {n} ファイル',
  '+{adds} −{dels} · {n} files': '+{adds} −{dels} · {n} ファイル',
  '{n} in': '入力 {n}',
  '{n} out': '出力 {n}',
  'Agents': 'エージェント',
  'Open {name} in Finder': '{name} を Finder で開く',
  'Open in Finder': 'Finder で開く',
  'Open {name} in File Explorer': '{name} をエクスプローラーで開く',
  'Open in File Explorer': 'エクスプローラーで開く',
  'Show in File Explorer': 'エクスプローラーで表示',
  'Show in Finder': 'Finder で表示',
  'General': '一般',
  'How Trivium looks, keeps sessions and gets your attention.':
    'Trivium の見た目、セッションの保持、通知のしかた。',
  'Appearance': '外観',
  'Language': '言語',
  "System follows your computer's language":
    '「システム」はコンピュータの言語に合わせます',
  'System': 'システム',
  'Theme': 'テーマ',
  'Auto follows light or dark mode on your computer':
    '「自動」はコンピュータのライトモードとダークモードに合わせます',
  'Auto': '自動',
  'Light': 'ライト',
  'Black': 'ブラック',
  'Text size': '文字サイズ',
  'Scales the whole window': 'ウインドウ全体を拡大縮小します',
  'Conversation width': '会話の幅',
  'The widest the conversation and message box can grow':
    '会話とメッセージ欄が広がる最大の幅です',
  'Standard': '標準',
  'Wide': '広い',
  'Extra wide': 'さらに広い',
  'Full width': '全幅',
  'Sessions': 'セッション',
  'Unload idle sessions': 'アイドル状態のセッションをアンロード',
  'Frees memory. An unloaded session reloads from disk when you open it.':
    'メモリを解放します。アンロードしたセッションは、開くとディスクから再読み込みされます。',
  'Unload idle sessions after':
    'アイドル状態のセッションをアンロードするまでの時間',
  'After 10 minutes': '10 分後',
  'After 30 minutes': '30 分後',
  'After 2 hours': '2 時間後',
  'Never': 'しない',
  'Notifications': '通知',
  'Only while Trivium is in the background.':
    'Trivium がバックグラウンドにあるときのみ。',
  'A run finishes': '実行が終わったとき',
  'Notify when a run finishes': '実行が終わったら通知',
  'A session needs your answer': 'セッションが回答を待っているとき',
  'A question or an approval from an extension': '拡張機能からの質問や承認',
  'Notify when a session is waiting': 'セッションが待機中なら通知',
  'Storage': '保存場所',
  "Sessions, logins and settings are pi's own, shared with the pi CLI.":
    'セッション、ログイン、設定は pi のもので、pi CLI と共有されます。',
  'Agent folder': 'エージェントフォルダ',
  'Session files': 'セッションファイル',
  'Trivium data': 'Trivium のデータ',
  'Beta': 'ベータ機能',
  'Still being tried out, so it may change or go away.':
    '試験中のため、変更またはなくなることがあります。',
  'Thread inbox': 'スレッドの受信トレイ',
  "Shows your conversations from every project as threads in one list, newest first. Settle a thread when you're done with it, and a new message brings it back. After {n} days without one, it settles itself.":
    'すべてのプロジェクトの会話をスレッドとして、新しい順に 1 つの一覧で表示します。用が済んだスレッドは対応済みにでき、新しいメッセージがあると一覧に戻ります。{n} 日間メッセージがないと、自動で対応済みになります。',
  'Log in again': '再ログイン',
  'Log in': 'ログイン',
  'Replace key': 'キーを置き換え',
  'Add API key': 'API キーを追加',
  '{n} models': '{n} 個のモデル',
  '{n} model': '{n} 個のモデル',
  'Models': 'モデル',
  'Log out': 'ログアウト',
  'OpenAI-compatible': 'OpenAI 互換',
  'Edit': '編集',
  'Models and logins': 'モデルとログイン',
  'Shared with the pi CLI through {path}': '{path} を通じて pi CLI と共有',
  'Not set': '未設定',
  'Connected': '接続済み',
  'No provider is connected yet. Add one below to start a session.':
    'まだプロバイダーが接続されていません。下で追加するとセッションを始められます。',
  'Custom endpoints': 'カスタムエンドポイント',
  'Local servers, proxies and anything else that speaks an API pi knows.':
    'ローカルサーバー、プロキシなど、pi が対応する API を話すもの。',
  'Add': '追加',
  'None yet. Add Ollama, LM Studio, vLLM or a proxy, and Trivium can fetch its models.':
    'まだありません。Ollama、LM Studio、vLLM やプロキシを追加すると、Trivium がそのモデルを取得できます。',
  'Add a provider': 'プロバイダーを追加',
  'Search providers': 'プロバイダーを検索',
  'Show fewer': '表示を減らす',
  'Show all {n} providers': '{n} 個のプロバイダーをすべて表示',
  'No provider matches “{query}”.':
    '「{query}」に一致するプロバイダーはありません。',
  '{n} tool': '{n} 個のツール',
  '{n} tools': '{n} 個のツール',
  '{n} off': '{n} 個オフ',
  'Details': '詳細',
  'Runs on this computer': 'このコンピュータで実行',
  'Reached over HTTP': 'HTTP 経由で接続',
  'Local': 'ローカル',
  'Remote': 'リモート',
  'Checking…': '確認中…',
  'Needs sign-in': 'サインインが必要',
  "Can't connect": '接続できません',
  'Off': 'オフ',
  'Tools reach the agent': 'ツールをエージェントに渡す方法',
  "How {name}'s tools reach the agent":
    '{name} のツールをエージェントに渡す方法',
  'How {name} reaches the agent': '{name} をエージェントに渡す方法',
  'Code mode': 'コードモード',
  "pi's default. The agent finds and calls them from codemode scripts, so they stay out of every prompt.":
    'pi のデフォルト。エージェントは codemode スクリプトから探して呼び出すので、毎回のプロンプトには含まれません。',
  'On search': '検索時',
  'The agent searches for the tools it needs, then calls them directly.':
    'エージェントが必要なツールを検索してから直接呼び出します。',
  'Always': '常に',
  'Sent with every prompt, like a built-in tool. Best for a few tools used often.':
    '組み込みツールのように毎回のプロンプトと一緒に送ります。よく使う少数のツールに向いています。',
  "Connected, but the agent can't reach them.":
    '接続済みですが、エージェントからは使えません。',
  'Turn it on to see its tools.': 'オンにするとツールが表示されます。',
  'This server offers no tools.': 'このサーバーにはツールがありません。',
  'Its tools show once it connects.': '接続するとツールが表示されます。',
  'Check connections to see its tools.':
    '接続を確認するとツールが表示されます。',
  'Runs': '実行コマンド',
  'URL': 'URL',
  'Resources': 'リソース',
  "Readable through pi's resource tools": 'pi のリソースツールで読み取れます',
  'Sign out': 'サインアウト',
  'Waiting for browser…': 'ブラウザを待っています…',
  'Sign in': 'サインイン',
  'Connect to {name}': '{name} に接続',
  'Reloaded {n} idle session':
    'アイドル状態のセッションを {n} 件再読み込みしました',
  'Reloaded {n} idle sessions':
    'アイドル状態のセッションを {n} 件再読み込みしました',
  'No idle sessions to reload':
    '再読み込みするアイドル状態のセッションはありません',
  'Connectors': 'コネクタ',
  'MCP servers that give the agent tools. Shared with the pi CLI through {path}':
    'エージェントにツールを提供する MCP サーバー。{path} を通じて pi CLI と共有',
  'Check connections': '接続を確認',
  '{on} of {total} servers on': '{total} 台のサーバーのうち {on} 台がオン',
  '{n} connected': '{n} 台が接続済み',
  '{n} tool available': '{n} 個のツールが利用可能',
  '{n} tools available': '{n} 個のツールが利用可能',
  '{n} needs sign-in': '{n} 台がサインイン待ち',
  '{n} need sign-in': '{n} 台がサインイン待ち',
  "{n} can't connect": '{n} 台が接続できません',
  'Open sessions keep the servers and tools they started with. Changes apply the next time a session loads.':
    '開いているセッションは開始時のサーバーとツールを使い続けます。変更は次にセッションを読み込むときに反映されます。',
  'Running sessions keep their setup until they finish':
    '実行中のセッションは終わるまで今の設定のままです',
  'Reload idle sessions': 'アイドル状態のセッションを再読み込み',
  'MCP servers': 'MCP サーバー',
  "Each server's tools are named mcp__server__tool. Expand a server to choose how its tools reach the agent.":
    '各サーバーのツール名は mcp__server__tool です。サーバーを展開すると、ツールをエージェントに渡す方法を選べます。',
  "A project's own servers in {file} load in its sessions once you trust the project, and replace a server here with the same name.":
    'プロジェクト独自のサーバーは {file} にあり、そのプロジェクトを信頼するとセッションで読み込まれ、ここにある同じ名前のサーバーに代わります。',
  'Loading…': '読み込み中…',
  'No MCP servers yet. Add one, or paste the {key} block from Claude, Cursor or VS Code.':
    'まだ MCP サーバーがありません。追加するか、Claude、Cursor、VS Code の {key} ブロックを貼り付けてください。',
  'Skipped entries': 'スキップされた項目',
  "pi leaves these out until they're fixed.":
    '修正されるまで pi はこれらを読み込みません。',
  'Builds and fixes software, with a shell and a Changes panel to review every edit.':
    'シェルと「変更」パネルを使って、すべての編集を確認しながらソフトウェアを作り、直します。',
  "In Code's folder": 'コードのフォルダにあります',
  'Added to Code from elsewhere': '別の場所からコードに追加',
  "Comes with Trivium. Remove it if Code shouldn't have it; Add can bring it back.":
    'Trivium に付属しています。コードで不要なら削除できます。「追加」で元に戻せます。',
  'From ~/.pi/agent, loaded by pi everywhere':
    '~/.pi/agent から。pi はどこでも読み込みます',
  "From the project's .pi folder": 'プロジェクトの .pi フォルダから',
  'From a pi package': 'pi パッケージから',
  'Built into pi': 'pi に組み込み',
  'Development only': '開発用のみ',
  'Mode': 'モード',
  'Added': '追加',
  'Trivium': 'Trivium',
  'Global': 'グローバル',
  'Project': 'プロジェクト',
  'Package': 'パッケージ',
  'Built-in': '組み込み',
  'Dev': '開発',
  'Failed to load': '読み込みに失敗',
  'Tools': 'ツール',
  'Commands': 'コマンド',
  'Hooks': 'フック',
  '{n} command': '{n} 個のコマンド',
  '{n} commands': '{n} 個のコマンド',
  '{n} hook': '{n} 個のフック',
  '{n} hooks': '{n} 個のフック',
  'From': '場所',
  'Remove {name} from Code': 'コードから {name} を削除',
  'Remove': '削除',
  'Load {name}': '{name} を読み込む',
  'Permissions': '権限',
  'Open folder': 'フォルダを開く',
  'Permission mode': '権限モード',
  'Plan mode': 'Plan モード',
  "Reads and plans, but can't edit files. Asks before commands, except ones that only read, and before reading outside the project.":
    '読み取りと計画だけを行い、ファイルは編集できません。読み取りだけのものを除くコマンドと、プロジェクト外の読み取りの前に確認します。',
  'Always ask': '常に確認',
  'Approve for me': '代わりに承認',
  'What Code asks you about before it runs. .env files are always blocked.':
    'Code が実行前に確認する内容。.env ファイルは常にブロックされます。',
  'Accept edits': '編集を許可',
  'Asks before each edit, each command and anything outside the project. Reading the project and commands that only read, like ls or git status, run without asking.':
    '編集、コマンド、プロジェクト外へのアクセスのたびに確認します。プロジェクトの読み取りと、ls や git status のような読み取りだけのコマンドは確認なしで実行します。',
  'Edits files in the project without asking. Asks before commands, except ones that only read, and before anything outside the project.':
    'プロジェクト内のファイルは確認なしで編集します。読み取りだけのものを除くコマンドと、プロジェクト外へのアクセスの前に確認します。',
  'Runs most things itself. Asks before rm -r, sudo and git push, and before changing files outside the project.':
    'ほとんどは自動で実行します。rm -r、sudo、git push と、プロジェクト外のファイルの変更の前に確認します。',
  'Runs everything without asking. .env files stay blocked.':
    '確認なしですべて実行します。.env ファイルはブロックされたままです。',
  'Run this command?\n\n{command}': 'このコマンドを実行しますか？\n\n{command}',
  'Change a file outside the project?\n\n{path}':
    'プロジェクト外のファイルを変更しますか？\n\n{path}',
  'Read outside the project?\n\n{path}':
    'プロジェクト外を読み取りますか？\n\n{path}',
  'Edit this file?\n\n{path}': 'このファイルを編集しますか？\n\n{path}',
  "Run subagents with commands that can't be checked first?\n\n{name}":
    '事前に確認できないコマンドを含むサブエージェントを実行しますか？\n\n{name}',
  "Run subagents with commands that can't be checked first?\n\n{name}\n\nThey also run:\n{command}":
    '事前に確認できないコマンドを含むサブエージェントを実行しますか？\n\n{name}\n\n次のコマンドも実行します:\n{command}',
  'Run this command when the subagent finishes?\n\n{command}':
    'サブエージェントの終了時にこのコマンドを実行しますか？\n\n{command}',
  'Allow `{prefix}` for this session': 'このセッションでは `{prefix}` を許可',
  'Allow edits in the project for this session':
    'このセッションではプロジェクトの編集を許可',
  'Allow {dir} for this session': 'このセッションでは {dir} を許可',
  'Deny': '拒否',
  'Deny and say what to do instead': '拒否して、代わりにどうするか伝える',
  'What should it do instead?': '代わりに何をすべきですか？',
  'Bypass permissions': '権限をバイパス',
  'Code': 'コード',
  '{on} of {total} extensions on': '{total} 個の拡張機能のうち {on} 個がオン',
  '{n} prompts': '{n} 個のプロンプト',
  '{n} running': '{n} 件実行中',
  'Nothing running': '実行中のものはありません',
  '{n} open {mode} session still uses the previous setup.':
    '開いている {mode} セッション {n} 件は、まだ以前の設定を使っています。',
  '{n} open {mode} sessions still use the previous setup.':
    '開いている {mode} セッション {n} 件は、まだ以前の設定を使っています。',
  'Changes apply the next time a {mode} session loads.':
    '変更は次に {mode} セッションを読み込むときに反映されます。',
  'Extensions': '拡張機能',
  "pi's own extensions load first, then Code's folder. Turn off anything Code should skip.":
    'pi 自身の拡張機能を先に読み込み、次にコードのフォルダを読み込みます。コードで不要なものはオフにしてください。',
  "Project extensions come from {path}, Code's most recent project. Changes apply when a session loads.":
    'プロジェクトの拡張機能は、コードで最近使ったプロジェクト {path} から読み込まれます。変更はセッションを読み込むときに反映されます。',
  "No extensions yet. Install a pi package, or put {ext} files in Code's folder.":
    'まだ拡張機能がありません。pi パッケージをインストールするか、コードのフォルダに {ext} ファイルを置いてください。',
  'Model': 'モデル',
  'New {mode} sessions': '新しい {mode} セッション',
  'Open sessions keep the model they use':
    '開いているセッションは今のモデルを使い続けます',
  "pi's default": 'pi のデフォルト',
  'Used when Code has no model of its own, and by the pi CLI':
    'Code に独自のモデルがないときに使います。pi CLI でも使われます',
  'What the agent can call in Code. Extensions can add more.':
    'コードでエージェントが呼び出せるもの。拡張機能で追加できます。',
  'Instructions': '指示',
  "Added to pi's system prompt for every Code session.":
    'すべてのコードセッションで pi のシステムプロンプトに追加されます。',
  'to': '〜',
  'or': 'または',
  'Keyboard shortcuts': 'キーボードショートカット',
  'Everything Trivium does from the keyboard.':
    'Trivium でキーボードからできること。',
  'Anywhere': 'どこでも',
  'New session': '新しいセッション',
  'Fold or unfold the sidebar': 'サイドバーを折りたたむ／展開する',
  'Find in the conversation or open file': '会話または開いているファイルを検索',
  'Rename the session': 'セッション名を変更',
  'Or the one the keyboard is on in the sidebar':
    'サイドバーでは、フォーカスのあるセッションが対象です',
  'Side panel': 'サイドパネル',
  'New tab, or jump to its search': '新しいタブを開く、またはその検索欄に移動',
  'Reopen the last closed tab': '最後に閉じたタブを開き直す',
  'Go to the terminal, or back to the message box':
    'ターミナルに移動、またはメッセージ欄に戻る',
  'Open or close Settings': '設定を開く／閉じる',
  'Message box': 'メッセージ欄',
  'Send': '送信',
  'While a run is going, this queues it for after the run':
    '実行中は、実行の後に送るよう待機列に入れます',
  'New line': '改行',
  "Steer the run that's going": '実行中の処理に指示を出す',
  'Reaches the agent after its current tool':
    '現在のツールが終わった後にエージェントへ届きます',
  'Stop the run': '実行を停止',
  'Prompt templates, skills and extension commands':
    'プロンプトテンプレート、スキル、拡張機能のコマンド',
  'Command menu': 'コマンドメニュー',
  'Move through the list': 'リスト内を移動',
  'Complete the command or suggestion': 'コマンドや候補を補完',
  'Complete, or send a command typed in full':
    '補完する、または入力し終えたコマンドを送信',
  'Close the menu': 'メニューを閉じる',
  'Questions from the agent': 'エージェントからの質問',
  'Shown in the conversation when an extension asks something.':
    '拡張機能が何か尋ねると会話に表示されます。',
  'Pick an option': '選択肢を選ぶ',
  'Move between options': '選択肢間を移動',
  'Pick the highlighted option or send an answer':
    'ハイライトされた選択肢を選ぶ、または回答を送信',
  'Allow, or send a long answer': '許可する、または長い回答を送信',
  'Dismiss or decline': '閉じる／断る',
  'Dialogs and lists': 'ダイアログとリスト',
  'Start the new session': '新しいセッションを開始',
  'Pick a project in New session': '「新しいセッション」でプロジェクトを選ぶ',
  'Move through search results and dropdowns':
    '検索結果やドロップダウン内を移動',
  'Jump to the first or last dropdown option':
    'ドロップダウンの最初／最後の選択肢へ移動',
  "What's new in Trivium {version}": 'Trivium {version} の新機能',
  'Got it': 'OK',
  "Don't show after updates": 'アップデート後に表示しない',
  'Turn this back on in Settings → About.': '設定 → 情報でオンに戻せます。',
  'Open Settings': '設定を開く',
  'Close': '閉じる',
  'Check now': '今すぐ確認',
  'Asking GitHub for the latest release…':
    'GitHub に最新リリースを問い合わせています…',
  'You have the latest version · checked {when}':
    '最新バージョンです · {when}に確認',
  'just now': 'たった今',
  '{time} ago': '{time}前',
  'Trivium {version} is available': 'Trivium {version} が利用可能です',
  'Update and restart': 'アップデートして再起動',
  'Download': 'ダウンロード',
  'Downloading {version} · {percent}%':
    '{version} をダウンロード中 · {percent}%',
  "Installing {version}. Trivium restarts when it's done.":
    '{version} をインストール中です。完了すると Trivium が再起動します。',
  '{version} is ready to install':
    '{version} をインストールする準備ができました',
  'Restart now': '今すぐ再起動',
  'Try again': '再試行',
  'Trivium looks for new releases on GitHub':
    'Trivium は GitHub で新しいリリースを確認します',
  'Status': '状態',
  "What's new": '新機能',
  'A desktop workspace for coding, built on pi.':
    'pi をベースにした、コーディングのためのデスクトップワークスペース。',
  'Versions': 'バージョン',
  'Updates': 'アップデート',
  'Check automatically': '自動で確認',
  'At startup and every few hours': '起動時と数時間ごと',
  'Check for updates automatically': 'アップデートを自動で確認',
  'Include beta versions': 'ベータ版も含める',
  'Betas get new features first, and may have more bugs':
    'ベータ版では新機能をいち早く使えますが、不具合が多い場合があります',
  'Offer beta versions as updates': 'ベータ版もアップデートとして提案',
  "Show what's new": '新機能を表示',
  'The first time a new version opens': '新しいバージョンを初めて開いたとき',
  "Show what's new after an update": 'アップデート後に新機能を表示',
  'Source code': 'ソースコード',
  'Issues and pull requests are welcome': 'Issue やプルリクエストを歓迎します',
  'License': 'ライセンス',
  'Plugins you write are yours to license':
    'あなたが書いたプラグインのライセンスは自由に決められます',
  '7 days': '7 日間',
  '30 days': '30 日間',
  'All time': '全期間',
  'Logged in through a subscription, so these replies have no price':
    'サブスクリプションでログインしているため、これらの返信に料金はありません',
  'Plan': 'プラン',
  'pi has no price for this model': 'pi にはこのモデルの料金情報がありません',
  '{n} response': '{n} 件の応答',
  '{n} responses': '{n} 件の応答',
  'Time to first token': '最初のトークンまでの時間',
  'Output speed': '出力速度',
  'First tokens are timed on new replies.':
    '最初のトークンまでの時間は新しい返信で計測されます。',
  'Averaged over every response.': 'すべての応答の平均です。',
  'First token timed on {timed} of {total} responses.':
    '{total} 件の応答のうち {timed} 件で最初のトークンを計測しました。',
  'Tokens': 'トークン',
  'Estimated cost': '推定コスト',
  'From cache': 'キャッシュから',
  'Responses': '応答',
  'Input': '入力',
  'Cache read': 'キャッシュ読み取り',
  'Output': '出力',
  '{n} input': '入力 {n}',
  '{n} cache read': 'キャッシュ読み取り {n}',
  '{n} output': '出力 {n}',
  'Point at a bar for its numbers': '棒にカーソルを合わせると数値を表示します',
  '{n} tokens': '{n} トークン',
  'Today': '今日',
  'Last 12 months': '過去 12 か月',
  '{n} active day': '活動日 {n} 日',
  '{n} active days': '活動日 {n} 日',
  '{n}-day streak': '{n} 日連続',
  'No replies': '返信なし',
  'Point at a day for its numbers':
    '日付にカーソルを合わせると数値を表示します',
  'Less': '少',
  'More': '多',
  'Usage': '使用量',
  'Tokens and estimated cost, counted from your sessions on this computer.':
    'このコンピュータのセッションから集計したトークン数と推定コスト。',
  'Time range': '期間',
  'Counting…': '集計中…',
  'since {date}': '{date} 以降',
  'none the {n} days before': 'その前の {n} 日間はなし',
  '{change}% on the {n} days before': '前の {n} 日間比 {change}%',
  'plus replies through a plan': 'プラン経由の返信は別',
  "from pi's price list": 'pi の料金表に基づく',
  'of input tokens': '入力トークンのうち',
  'in {n} session': '{n} 件のセッションで',
  'in {n} sessions': '{n} 件のセッションで',
  'No replies in this time. Usage shows once a session gets an answer.':
    'この期間に返信はありません。セッションに回答があると使用量が表示されます。',
  'Each day': '日ごと',
  'Each week': '週ごと',
  'Chart shows': 'グラフの表示',
  'Cost': 'コスト',
  'By model': 'モデル別',
  'Biggest sessions': '使用量の多いセッション',
  'Chat': 'チャット',
  "Costs are estimates from pi's price list, or from the price you set for a model with its gear button. Models used through a plan login, like a ChatGPT or GLM Coding Plan, show tokens only until you set one. Subagents count toward the session that started them, and deleted sessions no longer count.":
    'コストは pi の料金表、または歯車ボタンでモデルに設定した料金による推定です。ChatGPT や GLM Coding Plan などプランでログインして使うモデルは、料金を設定するまでトークン数のみ表示します。サブエージェントは起動したセッションに含まれ、削除したセッションは集計されません。',
  'Cache write': 'キャッシュ書き込み',
  'Price of {model}': '{model} の料金',
  "Dollars per million tokens. Every reply from this model on this page is costed at this price instead of pi's.":
    '100 万トークンあたりのドル。このページでは、このモデルのすべての応答を pi の料金ではなくこの料金で計算します。',
  'Enter a price of 0 or more for each kind of token.':
    'トークンの種類ごとに 0 以上の料金を入力してください。',
  "Use pi's price": 'pi の料金を使う',
  'Set the price of {model}': '{model} の料金を設定',
  'Settings sections': '設定のセクション',
  'Back to {mode}': '{mode} に戻る',
  'Settings': '設定',
  'Set up': '設定する',
  '{n} extension failed to load': '{n} 個の拡張機能を読み込めませんでした',
  '{n} extensions failed to load': '{n} 個の拡張機能を読み込めませんでした',
  '{n} error': '{n} 件のエラー',
  '{n} errors': '{n} 件のエラー',
  'About': '情報',
  'Run finished': '実行が終わりました',
  'Waiting for your answer': '回答を待っています',
  'View': '表示',
  'Stop and quit': '停止して終了',
  'Cancel': 'キャンセル',
  'A service started by Trivium is still running':
    'Trivium が起動したサービスがまだ実行中です',
  '{n} services started by Trivium are still running':
    'Trivium が起動した {n} 個のサービスがまだ実行中です',
  'Quitting stops them, such as dev servers and watchers your sessions started. To keep one, run it yourself outside Trivium.':
    '終了すると、セッションが起動した開発サーバーやウォッチャーなどは停止します。残したいものは Trivium の外で自分で実行してください。',
  'Attach files': 'ファイルを添付',
  'Add an extension': '拡張機能を追加',
  'Export session': 'セッションを書き出す',
  'Preview a file': 'ファイルをプレビュー',
  'Save image': '画像を保存',
  'Session moved to the Trash': 'セッションをゴミ箱に移動しました',
  '{n} sessions moved to the Trash': '{n} 件のセッションをゴミ箱に移動しました',
  'Session archived': 'セッションをアーカイブしました',
  '{n} sessions archived': '{n} 件のセッションをアーカイブしました',
  'Session settled': 'セッションを対応済みにしました',
  'Restart to update?': '再起動してアップデートしますか？',
  'Trivium restarts once {version} is downloaded, which stops the session that is running.':
    '{version} のダウンロードが終わると Trivium が再起動し、実行中のセッションは停止します。',
  'Trivium restarts once {version} is downloaded, which stops the {n} sessions that are running.':
    '{version} のダウンロードが終わると Trivium が再起動し、実行中の {n} 件のセッションは停止します。',
  'now': '今',
  'Yesterday': '昨日',
  'Trivium window': 'Trivium ウインドウ',
  'Minimize': '最小化',
  'Restore': '元に戻す',
  'Maximize': '最大化',
  'Show less': '折りたたむ',
  'Show full message': 'メッセージ全体を表示',
  'Dismiss': '閉じる',
  '“{title}” is waiting for your answer': '「{title}」が回答を待っています',
  'A session is waiting for your answer': 'セッションが回答を待っています',
  'Chats': 'チャット',
  'No project': 'プロジェクトなし',
  'Stop “{title}” before deleting it.':
    '削除する前に「{title}」を停止してください。',
  '1 changed file stays as it is, but can no longer be reverted from Trivium.':
    '変更された 1 個のファイルはそのまま残りますが、Trivium から元に戻せなくなります。',
  '{n} changed files stay as they are, but can no longer be reverted from Trivium.':
    '変更された {n} 個のファイルはそのまま残りますが、Trivium から元に戻せなくなります。',
  '{services} left running stops too.': '実行中の{services}も停止します。',
  '{services} left running stop too.': '実行中の{services}も停止します。',
  'Delete this session?': 'このセッションを削除しますか？',
  'Delete {n} sessions?': '{n} 件のセッションを削除しますか？',
  '{what} moves to the Trash, so you can still restore it from there. Files in the project folder are not touched.':
    '{what}はゴミ箱に移動するので、そこから元に戻せます。プロジェクトフォルダ内のファイルはそのままです。',
  'Delete session': 'セッションを削除',
  'Delete {n} sessions': '{n} 件のセッションを削除',
  'Exported to {path}': '{path} に書き出しました',
  'Session ID copied': 'セッション ID をコピーしました',
  'Unpin session': 'セッションの固定を解除',
  'Pin session': 'セッションを固定',
  'Rename session': 'セッション名を変更',
  'Session name': 'セッション名',
  'Enter saves, Esc keeps the old name': 'Enter で保存、Esc で元の名前のまま',
  'Export messages…': 'メッセージを書き出す…',
  'Copy session ID': 'セッション ID をコピー',
  'Stop the session before archiving it':
    'アーカイブする前にセッションを停止してください',
  'Stop the session before deleting it':
    '削除する前にセッションを停止してください',
  'Stop the session before settling it':
    '対応済みにする前にセッションを停止してください',
  'Stop “{title}” before archiving it.':
    'アーカイブする前に「{title}」を停止してください。',
  '“{title}”': '「{title}」',
  'Pinned': '固定済み',
  '{services} running': '{services}が実行中',
  'Unread': '未読',
  'Delete {title}': '{title} を削除',
  'The {mode} session in {project}': '{project} の {mode} セッション',
  'Every {mode} session in {project} ({n})':
    '{project} のすべての {mode} セッション（{n} 件）',
  'Unpin project': 'プロジェクトの固定を解除',
  'Pin project': 'プロジェクトを固定',
  'Archive all sessions': 'すべてのセッションをアーカイブ',
  'Show {n} more': 'さらに {n} 件を表示',
  'Archive all {mode} sessions in {project}':
    '{project} のすべての {mode} セッションをアーカイブ',
  'Archive session': 'セッションをアーカイブ',
  'Archive {n} sessions': '{n} 件のセッションをアーカイブ',
  'Archive {title}': '{title} をアーカイブ',
  'Settled': '対応済み',
  'Settle session': 'セッションを対応済みにする',
  'Settle {title}': '{title} を対応済みにする',
  'Un-settle session': '対応済みを解除',
  'Un-settle {title}': '{title} の対応済みを解除',
  'No active sessions.': '進行中のセッションはありません。',
  'Nothing needs you now.': '今、対応が必要なセッションはありません。',
  'Archive {project} in {mode}?': '{mode} の {project} をアーカイブしますか？',
  '{what} moves to Archived, so you can restore it from there.':
    '{what}は「アーカイブ済み」に移動し、そこから元に戻せます。',
  'Archived': 'アーカイブ済み',
  'Archived {mode} sessions': 'アーカイブ済みの {mode} セッション',
  'No archived {mode} sessions.':
    'アーカイブ済みの {mode} セッションはありません。',
  'Every archived {mode} session ({n})':
    'アーカイブ済みのすべての {mode} セッション（{n} 件）',
  'Restore {title}': '{title} を元に戻す',
  'Restore session': 'セッションを元に戻す',
  'Delete all': 'すべて削除',
  'New session in {project}': '{project} で新しいセッション',
  'No {mode} sessions yet.': 'まだ {mode} セッションはありません。',
  'Expand sidebar': 'サイドバーを展開',
  'Fold sidebar': 'サイドバーを折りたたむ',
  'Sessions · click to keep open': 'セッション · クリックで開いたままにする',
  'Search': '検索',
  'Memory': 'メモリ',
  'Projects': 'プロジェクト',
  'Update to {version}': '{version} にアップデート',
  'Downloads and restarts Trivium': 'ダウンロードして Trivium を再起動',
  'Opens the download page': 'ダウンロードページを開く',
  'Downloading {version}': '{version} をダウンロード中',
  'Installing {version}': '{version} をインストール中',
  "Trivium restarts when it's done": '完了すると Trivium が再起動します',
  'Restart to update': '再起動してアップデート',
  '{version} is ready': '{version} の準備ができました',
  'Update failed': 'アップデートに失敗しました',
  '1 service': '1 個のサービス',
  '{n} services': '{n} 個のサービス',
  'Process': 'プロセス',
  "Dev servers, watchers and other processes this session's commands leave running show up here, to open or stop.":
    'このセッションのコマンドが起動したままの開発サーバーやウォッチャーなどがここに表示され、開いたり停止したりできます。',
  'Stopping…': '停止中…',
  'Stop': '停止',
  'Started {when} in {folder}': '{when}に {folder} で起動',
  'Open in browser': 'ブラウザで開く',
  'Open in Preview': 'プレビューで開く',
  'Copy address': 'アドレスをコピー',
  'No output to show. It may write to a log file instead.':
    '表示する出力はありません。ログファイルに書き込んでいるのかもしれません。',
  'Image': '画像',
  '{ext} file': '{ext} ファイル',
  'File': 'ファイル',
  "Provider's message": 'プロバイダーからのメッセージ',
  'Edit message': 'メッセージを編集',
  'Sending starts over from here. Files stay as they are.':
    '送信するとここからやり直します。ファイルはそのままです。',
  'Copied': 'コピーしました',
  'Copy': 'コピー',
  'Copy code': 'コードをコピー',
  'Retry with another model': '別のモデルで再試行',
  'Retrying starts over from your message. Files stay as they are.':
    '再試行すると、メッセージの時点からやり直します。ファイルはそのままです。',
  'Copy message': 'メッセージをコピー',
  'Stop the run to edit an earlier message':
    '前のメッセージを編集するには実行を停止してください',
  'Fork from here': 'ここから分岐',
  'Fork into a new session from here': 'ここから新しいセッションに分岐',
  'first token {time}': '最初のトークン {time}',
  'Answered {when}, {time} after it was asked':
    '{when} に回答（質問から {time}）',
  'Answered {when}': '{when} に回答',
  'Copy response': '返信をコピー',
  'Hide panel': 'パネルを隠す',
  '1 file': '1 個のファイル',
  '{n} files': '{n} 個のファイル',
  'Changes': '変更',
  'Note': 'ノート',
  'Review': 'レビュー',
  'Document': '文書',
  'Scroll to latest': '最新までスクロール',
  'Context used: {used} of {total} tokens':
    '使用中のコンテキスト：{total} トークン中 {used}',
  'Context': 'コンテキスト',
  '{used} of {total} tokens': '{total} トークン中 {used}',
  'System prompt and tools': 'システムプロンプトとツール',
  'Conversation': '会話',
  'Exact count arrives with the next response':
    '正確な数は次の応答でわかります',
  'Automatic compaction is off': '自動圧縮はオフです',
  'Compacts automatically near {percent}%':
    '{percent}% 付近で自動的に圧縮します',
  'Steering': '指示',
  'Queued': '待機中',
  'after this tool': 'このツールの後',
  'after this run': 'この実行の後',
  'with your next message': '次のメッセージと一緒に',
  'Held': '保留中',
  'Goes out after you send or queue another message':
    '次のメッセージを送信するか待機に加えると、その後に送られます',
  'Steer': '指示',
  'Send now': '今すぐ送信',
  'Send first': '最初に送信',
  'Send first, once compacting is done': '圧縮が終わったら最初に送信',
  'Sending': '送信中',
  'Send into the running turn now': '実行中のターンに今すぐ送る',
  'Delete queued message': '待機中のメッセージを削除',
  'Pending work': '保留中の作業',
  "{model} can't read images. Pick another model to send them.":
    '{model} は画像を読めません。画像を送るには別のモデルを選んでください。',
  'Message': 'メッセージ',
  'Queue a message for after this run, or {keys} to steer it':
    'この実行の後に送るメッセージを入力。{keys} で実行中の処理に指示',
  'Ask for the next change, or type / for commands':
    '次の変更を依頼するか、/ でコマンドを入力',
  'Attach files or images': 'ファイルや画像を添付',
  'Stop ({key})': '停止（{key}）',
  "Just chat. Any files go in Trivium's own folder.":
    'チャットのみ。ファイルは Trivium 自身のフォルダに置かれます。',
  'Open another folder…': '別のフォルダを開く…',
  'Starting…': '開始中…',
  'Start session': 'セッションを開始',
  'This folder is not in a git repository.':
    'このフォルダは git リポジトリ内にありません。',
  '“{branch}” is not a valid branch name.':
    '「{branch}」は有効なブランチ名ではありません。',
  '1 session': '1 セッション',
  '{n} sessions': '{n} セッション',
  'Switch project': 'プロジェクトを切り替え',
  'Chat only': 'チャットのみ',
  'Work location': '作業場所',
  'Current directory': '現在のディレクトリ',
  'Separate worktree': '独立したワークツリー',
  'What should we work on?': '何に取り組みますか？',
  'What should we work on in {project}?': '{project} で何に取り組みますか？',
  'Ask anything': 'タスクや質問を入力',
  'Work with Trivium': 'Trivium と一緒に作業',
  'First message': '最初のメッセージ',
  'Start and send': '開始して送信',
  'Create and send': '作成して送信',
  'Create worktree and start': 'ワークツリーを作成して開始',
  'Git repository, HEAD detached': 'git リポジトリ（HEAD は切り離し状態）',
  'New branch': '新しいブランチ',
  'The original directory stays unchanged': '元のディレクトリは変更されません',
  'Changes go directly into the current directory':
    '変更は現在のディレクトリに直接書き込まれます',
  'Restore suggested branch name': '提案されたブランチ名に戻す',
  'Enter a branch name or ': 'ブランチ名を入力するか、',
  'use the suggestion': '候補を使用',
  'Search sessions': 'セッションを検索',
  'No sessions match.': '一致するセッションはありません。',
  'Decline': '拒否',
  'Allow': '許可',
  'Trust {project}?': '{project} を信頼しますか？',
  'This project has its own pi setup. Trusting it lets its settings apply and its extensions, MCP servers and packages run on your computer. Only trust projects you know.':
    'このプロジェクトには独自の pi の設定があります。信頼すると、その設定が適用され、拡張機能、MCP サーバー、パッケージがこのコンピュータで実行されます。よく知っているプロジェクトだけを信頼してください。',
  "Saved in pi's trust list, so the pi CLI remembers it too. “Just this time” asks again next launch.":
    'pi の信頼リストに保存されるので、pi CLI も覚えています。「今回のみ」を選ぶと次回の起動時にもう一度確認します。',
  "Don't trust": '信頼しない',
  'Just this time': '今回のみ',
  'Trust': '信頼する',
  'Your answer': '回答',
  'Answer': '回答する',
  'Remove {name}': '{name} を削除',
  'Preparing…': '準備中…',
  'new': '新規',
  'deleted': '削除',
  'File deleted.': 'ファイルは削除されました。',
  'Empty file.': '空のファイルです。',
  'History': '履歴',
  'Revert this file': 'このファイルを元に戻す',
  'may include your edits': 'あなたの編集を含む可能性があります',
  'It changed while a subagent or a background command was working, so it may include your own edits, and they would be lost too.':
    'サブエージェントまたはバックグラウンドのコマンドの実行中に変更されたため、あなた自身の編集を含む可能性があり、それも失われます。',
  'Some changed while a subagent or a background command was working, so they may include your own edits, and those would be lost too.':
    '一部はサブエージェントまたはバックグラウンドのコマンドの実行中に変更されたため、あなた自身の編集を含む可能性があり、それも失われます。',
  'This session created {file}, so reverting deletes it.':
    '{file} はこのセッションが作成したため、元に戻すと削除されます。',
  'Show older commits': 'さらに古いコミットを表示',
  'Close diff': '差分を閉じる',
  'No files changed.': '変更されたファイルはありません。',
  'Merge: changes against its first parent.': 'マージ：最初の親との差分です。',
  'That commit is not in this repository.':
    'そのコミットはこのリポジトリにありません。',
  'Commits and the files they changed': 'コミットと変更されたファイル',
  'No commits yet': 'コミットはまだありません',
  'Stop the run before reverting': '元に戻す前に実行を停止してください',
  'Revert {files}?': '{files} を元に戻しますか？',
  'Revert': '元に戻す',
  'Preview': 'プレビュー',
  'Open in editor': 'エディタで開く',
  'Open in VS Code': 'VS Code で開く',
  'Services': 'サービス',
  '{n} open': '{n} 個を表示中',
  'Show source': 'ソースを表示',
  'Show it rendered': 'レンダリング結果を表示',
  'Choose what the panel shows': 'パネルに表示する内容を選ぶ',
  'Panel views': 'パネルの表示',
  'Show in panel': 'パネルに表示',
  'Control center': 'コントロールセンター',
  'Launch, subagents, changes and files':
    '起動、サブエージェント、変更、ファイル',
  'Subagents': 'サブエージェント',
  '{n} earlier': '以前の {n} 件',
  'detached at {commit}': '{commit} で切り離し',
  'detached': '切り離し',
  'Binary file.': 'バイナリファイルです。',
  'No changes to the content.': '内容に変更はありません。',
  '{n} to push': 'プッシュ待ち {n}',
  '{n} to pull': 'プル待ち {n}',
  'Nothing to commit': 'コミットするものはありません',
  'This session': 'このセッション',
  'Other uncommitted changes': 'その他の未コミットの変更',
  'conflict': '競合',
  '{files} this session': 'このセッションで {files}',
  '1 other uncommitted file': 'ほかに未コミットのファイル 1 個',
  '{n} other uncommitted files': 'ほかに未コミットのファイル {n} 個',
  'Showing the first {n} changes.': '最初の {n} 件の変更を表示しています。',
  'This folder is too large to track what commands change. Edits are still tracked.':
    'このフォルダーは大きすぎるため、コマンドによる変更を追跡できません。編集は引き続き追跡されます。',
  'Diff of {file}': '{file} の差分',
  ', ': '、',
  'staged': 'ステージ済み',
  'untracked': '未追跡',
  'No changes yet': 'まだ変更はありません',
  'This file is too large to show a diff.':
    'このファイルは大きすぎて差分を表示できません。',
  'Extension': '拡張機能',
  'Prompt': 'プロンプト',
  'Skill': 'スキル',
  'Suggestions': '候補',
  'Notes': 'ノート',
  'Open file': 'ファイルを開く',
  '{file} goes back to how it was before this session changed it.':
    '{file} はこのセッションが変更する前の状態に戻ります。',
  'Reject': '却下',
  'Accept': '承認',
  'Reading': '読み込み中',
  'Editing': '編集中',
  'Writing': '書き込み中',
  'Running': '実行中',
  'Searching for': '検索中',
  'Finding': '探索中',
  'Listing': '一覧表示中',
  'Thinking': '思考中',
  'Using {tool}': '{tool} を使用中',
  'Waiting for output…': '出力を待っています…',
  'Working': '作業中',
  'Stopped': '停止',
  'Worked': '作業',
  'for {time}': '{time}',
  '{n} step': '{n} ステップ',
  '{n} steps': '{n} ステップ',
  '{n} failed': '{n} 件失敗',
  'Preview {file}': '{file} をプレビュー',
  'No text output.': 'テキスト出力はありません。',
  '{n} agent': '{n} 個のエージェント',
  '{n} agents': '{n} 個のエージェント',
  '+{n} more': 'ほか {n} 件',
  '{context} context': 'コンテキスト {context}',
  'Task': 'タスク',
  'Steps': 'ステップ',
  'Error': 'エラー',
  'Result': '結果',
  'Running in the background. Its result arrives as its own message.':
    'バックグラウンドで実行中です。結果は別のメッセージとして届きます。',
  'Failed': '失敗',
  'Done': '完了',
  'Waiting to start': '開始待ち',
  'Starting': '開始中',
  '{n} tok': '{n} トークン',
  'Started': '開始',
  'Delegating to': '委任中',
  'Delegated to': '委任先',
  'in the background': 'バックグラウンドで',
  'Running {n} subagents': '{n} 個のサブエージェントを実行中',
  'Ran {n} subagents': '{n} 個のサブエージェントを実行しました',
  '{n} done': '{n} 件完了',
  'in {time}': '（{time}）',
  'after {time}': '（{time} 後）',
  'finished': '完了しました',
  'failed': '失敗しました',
  'paused': '一時停止しました',
  'was stopped': '停止されました',
  'Hide result': '結果を隠す',
  'Show result': '結果を表示',
  "That isn't a subagent of this session.":
    'それはこのセッションのサブエージェントではありません。',
  'Runs on its own': '単独で実行中',
  "Open {agent}'s session": '{agent} のセッションを開く',
  'Shift-click opens it in a new window':
    'Shift キーを押しながらクリックすると新しいウインドウで開きます',
  '{n} working': '{n} 件作業中',
  '{n} queued': '{n} 件待機中',
  'Starting subagents…': 'サブエージェントを開始しています…',
  'Open its session': 'セッションを開く',
  'Open its session. Shift-click opens it in a new window.':
    'セッションを開きます。Shift キーを押しながらクリックすると新しいウインドウで開きます。',
  'Subagent session: {name}': 'サブエージェントのセッション: {name}',
  'Main thread': 'メインスレッド',
  'Open in a new window': '新しいウインドウで開く',
  'From the main agent': 'メインエージェントから',
  'Its session starts once it begins working.':
    '作業を始めるとセッションが表示されます。',
  'Loading its session…': 'セッションを読み込んでいます…',
  'Its answer went back to the main agent':
    '回答はメインエージェントに返されました',
  'Show in the Agents panel': 'エージェントパネルで表示',
  'Show its branch, files and patch': 'ブランチ、ファイル、パッチを表示',
  'Show its branch, files and patch in the Agents tab':
    'エージェントタブでブランチ、ファイル、パッチを表示',
  'Click opens its session beside the thread. Shift-click opens a new window.':
    'クリックするとスレッドの横にセッションを開きます。Shift キーを押しながらクリックすると新しいウインドウで開きます。',
  'Saved {name}': '{name} を保存しました',
  'Download {name}': '{name} をダウンロード',
  'Close preview': 'プレビューを閉じる',
  'Search…': '検索…',
  'Nothing matches': '一致するものはありません',
  'Choose…': '選択…',
  'No thinking': '思考なし',
  'Minimal': '最小',
  'Low': '低',
  'Medium': '中',
  'High': '高',
  'Extra high': '最高',
  'Max': '最大',
  '{model} (unavailable)': '{model}（利用不可）',
  'Choose a model': 'モデルを選択',
  'Thinking effort': '思考の深さ',
  'Model: {model}, thinking: {effort}': 'モデル：{model}、思考：{effort}',
  'Model: {model}': 'モデル：{model}',
  'Model and thinking effort': 'モデルと思考の深さ',
  'Vision': '画像対応',
  'Changed': '変更済み',
  'Use {model}': '{model} を使う',
  'Hide details': '詳細を隠す',
  'Edit details': '詳細を編集',
  'Display name': '表示名',
  'Context window': 'コンテキストウィンドウ',
  'Catalog value': 'カタログの値',
  'Max output tokens': '最大出力トークン',
  'Reads images': '画像を読める',
  'Thinks': '思考する',
  'Drop the changes in models.json': 'models.json の変更を破棄',
  "Use pi's values": 'pi の値を使う',
  "pi's values return on save": '保存すると pi の値に戻ります',
  'The server lists {n} models, {added} of them new':
    'サーバーには {n} 個のモデルがあり、うち {added} 個が新規です',
  'The server lists {n} models, all already in the list':
    'サーバーには {n} 個のモデルがあり、すべて一覧に登録済みです',
  "Turned off, it stays out of Trivium's model picker. The pi CLI still lists it.":
    'オフにすると Trivium のモデル選択には表示されません。pi CLI には引き続き表示されます。',
  "The server lists {n} models, {added} of them new; turned off the {off} it doesn't list":
    'サーバーには {n} 個のモデルがあり、うち {added} 個が新規です。サーバーにない {off} 個はオフにしました',
  "The server lists {n} models; turned off the {off} it doesn't list":
    'サーバーには {n} 個のモデルがあります。サーバーにない {off} 個はオフにしました',
  '{on} of {total} on': '{total} 個中 {on} 個オン',
  'Search models': 'モデルを検索',
  'Search models or providers': 'モデルまたはプロバイダーを検索',
  'Fetching…': '取得中…',
  'Fetch again': 'もう一度取得',
  'Fetch models': 'モデルを取得',
  'Turn on all shown': '表示中のものをすべてオン',
  'Turn all on': 'すべてオン',
  'Turn off all shown': '表示中のものをすべてオフ',
  'Turn all off': 'すべてオフ',
  'No model matches “{query}”.': '「{query}」に一致するモデルはありません。',
  'Installed {name}': '{name} をインストールしました',
  'Added {name} back': '{name} を元に戻しました',
  'A pi package loads in Code and the pi CLI. You can turn it off for Code.':
    'pi パッケージは Code と pi CLI で読み込まれます。Code ではオフにできます。',
  'pi-mcp-adapter, npm:@scope/name or github.com/owner/repo':
    'pi-mcp-adapter、npm:@scope/name、github.com/owner/repo など',
  'Installing…': 'インストール中…',
  'Install': 'インストール',
  'Installs {source}': '{source} をインストールします',
  'An npm name, a git repository, an https URL or a gallery link.':
    'npm の名前、git リポジトリ、https の URL、ギャラリーのリンクのいずれか。',
  'Recommended for {mode}': '{mode} におすすめ',
  'Browse the gallery': 'ギャラリーを見る',
  'Show details': '詳細を表示',
  'Comes with Trivium. Remove it from the extension list.':
    'Trivium に付属しています。拡張機能の一覧から削除できます。',
  'Built in': '組み込み',
  'Installed': 'インストール済み',
  'Adding…': '追加中…',
  'Add back': '元に戻す',
  "Packages run code with your permissions. Review a package's source before installing it.":
    'パッケージはあなたの権限でコードを実行します。インストールする前にソースを確認してください。',
  'Choose a file or folder…': 'ファイルまたはフォルダを選択…',
  'Connect {name}': '{name} に接続',
  'Enter this code at': '次のページでこのコードを入力してください：',
  'Open the page again': 'ページをもう一度開く',
  'Continue': '続ける',
  'Connected.': '接続しました。',
  'Login cancelled.': 'ログインはキャンセルされました。',
  "Saved {name}'s models": '{name} のモデルを保存しました',
  '{name} models': '{name} のモデル',
  "Change what pi knows of {name}'s models, or add ones its catalog doesn't list yet. Saved in pi's {file}, so the pi CLI sees the same.":
    'pi が知っている {name} のモデル情報を変更したり、カタログにまだないモデルを追加したりできます。pi の {file} に保存されるので、pi CLI にも反映されます。',
  'Base URL': 'ベース URL',
  "Leave empty for {name}'s own. A proxy's URL here applies to every model, and the login stays as it is.":
    '空欄なら {name} 自身の URL を使います。ここにプロキシの URL を入れるとすべてのモデルに適用され、ログインはそのままです。',
  'Add a model by ID': 'ID でモデルを追加',
  '{name} lists no models yet. Add one by its ID.':
    '{name} にはまだモデルがありません。ID で追加してください。',
  'Saving…': '保存中…',
  'Save': '保存',
  'Give the endpoint a name.': 'エンドポイントに名前を付けてください。',
  'A provider called “{id}” exists already. Choose another ID.':
    '「{id}」というプロバイダーはすでにあります。別の ID を選んでください。',
  'Choose at least one model, or add one by its ID.':
    '少なくとも 1 つのモデルを選ぶか、ID で追加してください。',
  'Remove {name}?': '{name} を削除しますか？',
  'Its models disappear from Trivium and the pi CLI. Sessions that use them stay as they are.':
    'そのモデルは Trivium と pi CLI から消えます。それを使っているセッションはそのままです。',
  'Edit {name}': '{name} を編集',
  'Add a custom endpoint': 'カスタムエンドポイントを追加',
  "For Ollama, LM Studio, vLLM, a proxy or any server that speaks one of these APIs. Saved in pi's {file}, so the pi CLI offers the same models.":
    'Ollama、LM Studio、vLLM、プロキシなど、これらの API のいずれかを話すサーバー向けです。pi の {file} に保存されるので、pi CLI でも同じモデルが使えます。',
  'Name': '名前',
  'OpenAI-compatible (Chat Completions)': 'OpenAI 互換（Chat Completions）',
  'OpenAI Responses': 'OpenAI Responses',
  'Anthropic Messages': 'Anthropic Messages',
  'Google Gemini': 'Google Gemini',
  'API key': 'API キー',
  'Not needed for local servers': 'ローカルサーバーでは不要です',
  "Written to models.json as typed. {env} reads an environment variable instead, {command} a command's output.":
    '入力どおりに models.json に書き込まれます。{env} なら環境変数を、{command} ならコマンドの出力を読み込みます。',
  'Add a model by ID, such as qwen3:8b': 'ID でモデルを追加（例：qwen3:8b）',
  "Fetch the endpoint's models, or add one by its ID. Limits and abilities can be set per model.":
    'エンドポイントのモデルを取得するか、ID で追加してください。上限や機能はモデルごとに設定できます。',
  'Remove endpoint': 'エンドポイントを削除',
  'memory_write, memory_search, memory_read and /memory':
    'memory_write、memory_search、memory_read と /memory',
  'Remembers how each project builds and runs, and the corrections you give, across sessions.':
    '各プロジェクトのビルドや実行方法、あなたが伝えた修正点を、セッションをまたいで覚えます。',
  "Keeps each project's memory in .pi/memory/MEMORY.md, and asks once per project before loading it. Refuses to save secrets.":
    '各プロジェクトのメモリを .pi/memory/MEMORY.md に保存し、読み込む前にプロジェクトごとに一度確認します。秘密情報は保存しません。',
  'Type-checking, linters and language-server diagnostics after each edit':
    '編集のたびに型チェック、リンター、言語サーバーの診断',
  'The agent sees the errors its edits caused right away, instead of finishing with broken code.':
    'エージェントは自分の編集が起こしたエラーをすぐに確認でき、壊れたコードのまま終わりません。',
  'A large download, about 25 MB.': 'ダウンロードは大きく、約 25 MB です。',
  'A read-only /plan mode': '読み取り専用の /plan モード',
  'Agree on an approach before any file changes, then implement it in this session or a fresh one.':
    'ファイルを変更する前に方針を決め、このセッションか新しいセッションで実装します。',
  "Its status indicator doesn't show in Trivium; /plan itself works.":
    'ステータス表示は Trivium には出ませんが、/plan 自体は動きます。',
  'A subagent tool with scout, reviewer and researcher agents':
    'scout、reviewer、researcher エージェントを備えたサブエージェントツール',
  "Hands side tasks such as exploring the codebase or reviewing a change to a separate agent, keeping this session's context focused.":
    'コードベースの探索や変更のレビューなどの副次的な作業を別のエージェントに任せ、このセッションのコンテキストを集中させます。',
  "Its live progress widget doesn't show in Trivium.":
    'ライブの進捗ウィジェットは Trivium には表示されません。',
  'A /simplify review of uncommitted, staged or chosen changes':
    '未コミット、ステージ済み、または選んだ変更を /simplify でレビュー',
  'Checks recent changes for clarity and consistency before you keep them.':
    '残す前に、最近の変更がわかりやすく一貫しているか確認します。',
  'Added {names}': '{names} を追加しました',
  'Its tools disappear from new sessions here and in the pi CLI. A sign-in stays saved in case you add it again.':
    'そのツールは、ここと pi CLI の新しいセッションから消えます。サインイン情報は再び追加するときのために残ります。',
  'Add an MCP server': 'MCP サーバーを追加',
  "Saved in pi's {file}, so the pi CLI connects to the same servers.":
    'pi の {file} に保存されるので、pi CLI も同じサーバーに接続します。',
  'How to add it': '追加方法',
  'Command': 'コマンド',
  'Paste JSON': 'JSON を貼り付け',
  'Name, for a single entry': '名前（単一の項目の場合）',
  'Letters, digits, - and _. Its tools are named {tool}.':
    '英字、数字、- と _。ツール名は {tool} になります。',
  'A program and its arguments, run without a shell. Quote an argument with spaces; {home} is your home folder.':
    'プログラムとその引数。シェルを通さずに実行します。スペースを含む引数は引用符で囲んでください。{home} はホームフォルダです。',
  'Environment': '環境変数',
  "One {pair} per line. {env} reads your environment, {command} a command's output.":
    '1 行に 1 つの {pair}。{env} は環境変数を、{command} はコマンドの出力を読み込みます。',
  'Streamable HTTP. For a server that lists an /sse address, try /mcp instead.':
    'Streamable HTTP です。/sse のアドレスを示すサーバーなら、代わりに /mcp を試してください。',
  'Headers': 'ヘッダー',
  'One {pair} per line. Without an Authorization header, you sign in through the browser when the server asks.':
    '1 行に 1 つの {pair}。Authorization ヘッダーがなければ、サーバーに求められたときにブラウザでサインインします。',
  "From Claude Desktop, Claude Code, Cursor or VS Code: the whole {key} block, or one server's entry.":
    'Claude Desktop、Claude Code、Cursor、VS Code から：{key} ブロック全体、または 1 つのサーバーの項目。',
  'Description': '説明',
  'Optional': '任意',
  'What it offers, in a sentence. The agent reads it to decide when to look at its tools.':
    '何ができるかを 1 文で。エージェントはこれを読んでツールを見るかどうかを判断します。',
  'Remove server': 'サーバーを削除',
  'Open files': '開いているファイル',
  'Close {name}': '{name} を閉じる',
  'Reload': '再読み込み',
  'Open with default app': '既定のアプリで開く',
  'Copy path': 'パスをコピー',
  'Turn scripts off': 'スクリプトをオフにする',
  'Choose a file to preview': 'プレビューするファイルを選ぶ',
  'Click a file path in the conversation, or the eye on a changed file. HTML, Markdown, images, PDFs and text open here.':
    '会話内のファイルパスか、変更されたファイルの目のアイコンをクリックしてください。HTML、Markdown、画像、PDF、テキストがここで開きます。',
  'Choose a file': 'ファイルを選ぶ',
  'Scripts are off for this page.': 'このページのスクリプトはオフです。',
  'Run scripts': 'スクリプトを実行',
  'Showing the start of this {size} file. Open it to read the rest.':
    'この {size} のファイルの冒頭を表示しています。続きはファイルを開いて読んでください。',
  "Can't preview this file": 'このファイルはプレビューできません',
  '{size}, changed {when}.': '{size}、{when}に変更。',
  'Showing the first {n} rows': '最初の {n} 行を表示',
  '{n} row': '{n} 行',
  '{n} rows': '{n} 行',
  '{n} column': '{n} 列',
  '{n} columns': '{n} 列',
  'Could not read this presentation right now. Try reloading once editing finishes.':
    'このプレゼンテーションを今は読み込めません。編集が終わってから再読み込みしてください。',
  "This file uses PowerPoint's pre-2007 format (.ppt), which Trivium can't show. Open it in another app, or save it as .pptx to preview it here.":
    'このファイルは PowerPoint 2007 より前の形式（.ppt）のため、Trivium では表示できません。別のアプリで開くか、.pptx で保存するとここでプレビューできます。',
  'It may be damaged, or too large to show here.':
    'ファイルが破損しているか、大きすぎるため表示できません。',
  'Preparing a more exact view…': 'より正確な表示を準備中…',
  'You can keep editing the file meanwhile.':
    'その間もファイルの編集を続けられます。',
  'Could not convert this .ppt file for preview.':
    'この .ppt ファイルをプレビュー用に変換できませんでした。',
  'Updating slide preview…': 'スライドのプレビューを更新中…',
  'Rendering slide preview…': 'スライドのプレビューを生成中…',
  "Can't preview this presentation":
    'このプレゼンテーションはプレビューできません',
  'note': 'メモ',
  'tool quirk': 'ツールの癖',
  'convention': '規約',
  'failure': '失敗',
  'correction': '訂正',
  'insight': '気づき',
  'preference': '好み',
  'All': 'すべて',
  'Conventions': '規約',
  'Lessons': '教訓',
  'Preferences': '好み',
  'Everywhere': 'どこでも',
  'Workspaces': 'ワークスペース',
  'None yet. A project gets one when the agent first saves something there.':
    'まだありません。エージェントがプロジェクトで初めて何かを保存すると作られます。',
  'Logs': 'ログ',
  'Daily log': '日々のログ',
  '{n} day': '{n} 日',
  '{n} days': '{n} 日',
  'Recently deleted': '最近削除した項目',
  'Deleted “{text}”': '「{text}」を削除しました',
  'Undo': '元に戻す',
  'Not loading: turned off for this workspace':
    '読み込みません：このワークスペースではオフです',
  "Full: the last entry doesn't load": '上限：最後の項目は読み込まれません',
  "Full: the last {n} entries don't load":
    '上限：最後の {n} 件は読み込まれません',
  'load into each session': '各セッションに読み込まれます',
  '{used} of {limit} characters': '{limit} 文字中 {used} 文字',
  'Failures and corrections from the last 30 days reach every new session':
    '過去 30 日の失敗と訂正は、すべての新しいセッションに届きます',
  'Recalled': '想起',
  'Move to top': '先頭へ移動',
  'Delete': '削除',
  'Category': 'カテゴリ',
  'One line in {file}. Enter saves, Esc cancels.':
    '{file} の 1 行です。Enter で保存、Esc でキャンセル。',
  'One line. Enter saves, Esc cancels.':
    '1 行です。Enter で保存、Esc でキャンセル。',
  'Add something to remember, such as how to start the dev server':
    '覚えておくことを追加（例：開発サーバーの起動方法）',
  'New memory': '新しいメモリ',
  'Workspace': 'ワークスペース',
  'Preferences and facts that follow you into every project.':
    'すべてのプロジェクトについてくる好みや事実。',
  'What the agent knows about this project, loaded into every session here.':
    'エージェントがこのプロジェクトについて知っていること。ここでのすべてのセッションに読み込まれます。',
  'Search everywhere': 'どこでも検索',
  'Search this workspace': 'このワークスペースを検索',
  'Entries': '項目',
  'Loaded from the top, so move what matters most up.':
    '上から読み込まれるので、大事なものを上に移動してください。',
  'Saved by the agent when you ask it to remember, or when you correct it.':
    '覚えるよう頼んだときや訂正したときに、エージェントが保存します。',
  'Show': '表示',
  'Nothing yet. The agent saves here what you ask it to remember in every project.':
    'まだありません。すべてのプロジェクトで覚えておくよう頼んだことがここに保存されます。',
  'Nothing here yet.': 'まだ何もありません。',
  'No entries match.': '一致する項目はありません。',
  "Past {limit} characters. These don't load, but the agent can still find them with search.":
    '{limit} 文字を超えた分です。読み込まれませんが、エージェントは検索で見つけられます。',
  'tracked by git, so everyone with the repository gets it':
    'git で追跡されているので、リポジトリを持つ全員に共有されます',
  'not committed yet': 'まだコミットされていません',
  'ignored by git, so it stays on this computer':
    'git で無視されているので、このコンピュータにだけ残ります',
  'not in a git repository, so it stays on this computer':
    'git リポジトリにないので、このコンピュータにだけ残ります',
  'Not asked yet. The next session here asks before loading it.':
    'まだ確認していません。ここでの次のセッションが読み込む前に確認します。',
  'Sessions here load it. Turning it off applies to new sessions; the file stays.':
    'ここでのセッションが読み込みます。オフにすると新しいセッションに反映され、ファイルは残ります。',
  "Turned off, so sessions here don't load it. The file stays.":
    'オフなので、ここでのセッションは読み込みません。ファイルは残ります。',
  'This workspace': 'このワークスペース',
  'Load in sessions here': 'ここでのセッションで読み込む',
  'Memory file': 'メモリファイル',
  'Adds it to .git/info/exclude, which only this computer reads':
    'このコンピュータだけが読む .git/info/exclude に追加します',
  'Keep it to me': '自分だけに残す',
  'Notes the agent keeps as it works, by day, across every project.':
    'エージェントが作業しながら日ごとに残すノート。すべてのプロジェクトにまたがります。',
  'Search the log': 'ログを検索',
  'Loaded': '読み込み',
  'Today and yesterday, in every session':
    '今日と昨日の分を、すべてのセッションで',
  'Failures and corrections from the last 30 days': '過去 30 日の失敗と訂正',
  'Searched': '検索',
  'Every older day, when the agent looks':
    'それより前の日は、エージェントが探すときに',
  'Days': '日付',
  'One file per day, newest first.': '1 日 1 ファイル、新しい順。',
  'No log yet. The agent writes here as it works.':
    'まだログはありません。エージェントが作業しながらここに書きます。',
  'Not loaded': '読み込まれません',
  "What you or the agent deleted stays here until it's restored.":
    'あなたやエージェントが削除したものは、元に戻すまでここに残ります。',
  'Nothing deleted.': '削除したものはありません。',
  'Resize sidebar': 'サイドバーの幅を変更',
  'Resize panel': 'パネルの幅を変更',
  'Resize file view': 'ファイル表示の幅を変更',
  'Pick another model to keep going.': '続けるには別のモデルを選んでください。',
  'It resets in a minute or so.': '1 分ほどでリセットされます。',
  'It resets in about {n} minutes.': '約 {n} 分後にリセットされます。',
  'It resets in about {n} hours.': '約 {n} 時間後にリセットされます。',
  "You've reached the ChatGPT usage limit your workspace admin set. Only an admin can raise it.":
    'ワークスペースの管理者が設定した ChatGPT の使用上限に達しました。上限を上げられるのは管理者だけです。',
  'Workspace usage limits': 'ワークスペースの使用上限',
  'It resets after a while; your usage page shows when.':
    'しばらくするとリセットされます。時刻は使用量のページで確認できます。',
  "You've reached your ChatGPT plan's usage limit.":
    'ChatGPT プランの使用上限に達しました。',
  'ChatGPT usage': 'ChatGPT の使用量',
  "Your OpenAI API account has run out of credit. Add credit in OpenAI's billing settings, or pick another model to keep going.":
    'OpenAI API アカウントのクレジットがなくなりました。OpenAI の請求設定でクレジットを追加するか、別のモデルを選んで続けてください。',
  'OpenAI billing': 'OpenAI の請求',
  'OpenCode Go limits': 'OpenCode Go の上限',
  "You've used up OpenCode's free usage. Subscribe to OpenCode Go, or pick another model to keep going.":
    'OpenCode の無料枠を使い切りました。OpenCode Go に登録するか、別のモデルを選んで続けてください。',
  "You've reached an OpenCode Go usage limit. Go has 5-hour, weekly and monthly limits; it can fall back to your Zen balance if you turn that on in OpenCode.":
    'OpenCode Go の使用上限に達しました。Go には 5 時間、週、月ごとの上限があります。OpenCode で有効にすれば Zen の残高に切り替えられます。',
  'Your DeepSeek balance has run out. Top it up, or pick another model to keep going.':
    'DeepSeek の残高がなくなりました。チャージするか、別のモデルを選んで続けてください。',
  'Top up DeepSeek': 'DeepSeek にチャージ',
  'It resets at {time}.': '{time} にリセットされます。',
  'Your Z.ai account has no balance or resource package left. Recharge it, or pick another model to keep going.':
    'Z.ai アカウントに残高もリソースパッケージも残っていません。チャージするか、別のモデルを選んで続けてください。',
  'Your GLM Coding Plan has expired. Renew it, or pick another model to keep going.':
    'GLM Coding Plan の期限が切れました。更新するか、別のモデルを選んで続けてください。',
  "Your GLM Coding Plan doesn't include this model.":
    'GLM Coding Plan にはこのモデルが含まれていません。',
  'Z.ai has slowed your requests under its Fair Usage Policy, and asks for a request on its site to restore access.':
    'Z.ai は公正利用ポリシーに基づいてリクエストを制限しており、アクセスを戻すにはサイトで申請が必要です。',
  '5-hour': '5 時間',
  'weekly': '週間',
  'weekly or monthly': '週間または月間',
  '{n}-hour': '{n} 時間',
  "Your balance can't cover extra usage.":
    '残高では追加の使用量をまかなえません。',
  'Extra usage is blocked by your monthly spend limit.':
    '月間の支出上限により追加の使用はブロックされています。',
  "You've reached your GLM Coding Plan's {span} usage limit.":
    'GLM Coding Plan の{span}の使用上限に達しました。',
  "You've reached your GLM Coding Plan's usage limit.":
    'GLM Coding Plan の使用上限に達しました。',
  'Xiaomi MiMo console': 'Xiaomi MiMo コンソール',
  'Your Xiaomi MiMo balance has run out. Recharge it, or pick another model to keep going.':
    'Xiaomi MiMo の残高がなくなりました。チャージするか、別のモデルを選んで続けてください。',
  'Your Xiaomi MiMo Token Plan quota is used up.':
    'Xiaomi MiMo の Token Plan の枠を使い切りました。',
  'Xiaomi MiMo turned the request away: either requests came too fast, or your Token Plan quota is used up. Wait a minute and try again; if it keeps happening, check your quota, or pick another model to keep going.':
    'Xiaomi MiMo がリクエストを拒否しました。リクエストが速すぎたか、Token Plan の枠を使い切った可能性があります。1 分待ってからもう一度試してください。続くようなら枠を確認するか、別のモデルを選んで続けてください。',
  'Xiaomi MiMo is limiting how fast requests can be sent. Wait a minute and try again.':
    'Xiaomi MiMo がリクエストの速度を制限しています。1 分待ってからもう一度試してください。',
  'This session no longer exists.': 'このセッションはもうありません。',
  'Stop the run before editing an earlier message.':
    '前のメッセージを編集する前に実行を停止してください。',
  'Write a message to send.': '送信するメッセージを入力してください。',
  'This session has not been saved yet. Send a message before forking it.':
    'このセッションはまだ保存されていません。分岐する前にメッセージを送ってください。',
  'That message is no longer in this session.':
    'そのメッセージはもうこのセッションにありません。',
  'Wait for the run to finish, or stop it, before compacting.':
    '圧縮する前に、実行が終わるのを待つか停止してください。',
  'Compacting the conversation…': '会話を圧縮しています…',
  'Conversation compacted': '会話を圧縮しました',
  'Conversation compacted above': 'ここより上の会話は圧縮されました',
  'The agent sees a summary of the conversation above from here on.':
    'ここから先、エージェントには上の会話の要約だけが渡されます。',
  'Give the session a name: /name <title>':
    'セッションに名前を付けてください：/name <タイトル>',
  'Unknown model {model}': '不明なモデル {model}',
  'Stop the run before reverting its changes.':
    '変更を元に戻す前に実行を停止してください。',
  'That image is no longer in this session.':
    'その画像はもうこのセッションにありません。',
  'This session did not change that file.':
    'このセッションはそのファイルを変更していません。',
  "There's no file at {path}.": '{path} にファイルはありません。',
  "Only files in this session's project can be previewed.":
    'プレビューできるのはこのセッションのプロジェクト内のファイルだけです。',
  'That file has no changes any more.':
    'そのファイルにはもう変更がありません。',
  '“{title}” is still running. Stop it before deleting.':
    '「{title}」はまだ実行中です。削除する前に停止してください。',
  '“{title}” is still running. Stop it before archiving.':
    '「{title}」はまだ実行中です。アーカイブする前に停止してください。',
  "Installing {source} needs {tool}, and it isn't installed or isn't on your PATH.":
    '{source} のインストールには {tool} が必要ですが、インストールされていないか PATH にありません。',
  "npm couldn't install {name}. Check the package name and your network connection.":
    'npm で {name} をインストールできませんでした。パッケージ名とネットワーク接続を確認してください。',
  "git couldn't clone {name}. Check the address and that you can access the repository.":
    'git で {name} をクローンできませんでした。アドレスと、リポジトリにアクセスできるかを確認してください。',
  "Installed, but pi's settings could not be saved: {error}":
    'インストールしましたが、pi の設定を保存できませんでした：{error}',
  'This session is not open.': 'このセッションは開いていません。',
  'Stopped before it was sent.': '送信される前に停止されました。',
  'The last update could not be installed: {reason}':
    '前回のアップデートをインストールできませんでした：{reason}',
  'The last update could not be installed.':
    '前回のアップデートをインストールできませんでした。',
  'GitHub answered 403 (rate limited, try again later).':
    'GitHub が 403 を返しました（レート制限中です。しばらくしてから再試行してください）。',
  'GitHub answered {status}.': 'GitHub が {status} を返しました。',
  'Could not check for updates: {error}':
    'アップデートを確認できませんでした：{error}',
  'There is no update to install.':
    'インストールするアップデートはありません。',
  "This update can't be installed from Trivium.":
    'このアップデートは Trivium からインストールできません。',
  'The update could not be installed: {error}':
    'アップデートをインストールできませんでした：{error}',
  'Trivium is running from source. Pull the new version with git instead.':
    'Trivium はソースから実行されています。新しいバージョンは git で取得してください。',
  "The portable EXE can't update itself. Download the ZIP instead.":
    'ポータブル版の EXE は自分自身をアップデートできません。代わりに ZIP をダウンロードしてください。',
  'This release has no download for {platform} {arch}.':
    'このリリースには {platform} {arch} 向けのダウンロードがありません。',
  'Move Trivium to your Applications folder to update it from here.':
    'ここからアップデートするには、Trivium を「アプリケーション」フォルダに移動してください。',
  "Trivium can't write to {folder}. Download the new version and replace it yourself.":
    'Trivium は {folder} に書き込めません。新しいバージョンをダウンロードして自分で置き換えてください。',
  'The download failed ({status}).': 'ダウンロードに失敗しました（{status}）。',
  'The download is incomplete ({received} of {size} bytes).':
    'ダウンロードが不完全です（{size} バイト中 {received} バイト）。',
  "The download doesn't match the release's checksum.":
    'ダウンロードしたファイルがリリースのチェックサムと一致しません。',
  'The download has no {file}.':
    'ダウンロードしたファイルに {file} がありません。',
  'The disk image has no app in it.':
    'ディスクイメージにアプリが入っていません。',
  'Log in with {name}': '{name} でログイン',
  'Enter API key': 'API キーを入力',
  'Continue in your browser.': 'ブラウザで続けてください。',
  'That file is no longer open.': 'そのファイルはもう開いていません。',
  '{file} is gone.': '{file} はなくなりました。',
  '{name} is a folder. Attach files instead.':
    '{name} はフォルダです。ファイルを添付してください。',
  '{name} is larger than 1 MB. Attach a smaller file.':
    '{name} は 1 MB を超えています。もっと小さいファイルを添付してください。',
  '{name} is not a text file or a supported image.':
    '{name} はテキストファイルでも、対応している画像でもありません。',
  '{name} could not be converted to an image the model can read.':
    '{name} をモデルが読める画像に変換できませんでした。',
  '{name} is too large to send, even after resizing.':
    '{name} は縮小しても大きすぎて送信できません。',
  'An attachment expired. Attach it again.':
    '添付ファイルの有効期限が切れました。もう一度添付してください。',
  "That isn't valid JSON: {error}": '有効な JSON ではありません：{error}',
  "Paste a JSON object: an mcpServers block, or one server's entry.":
    'JSON オブジェクトを貼り付けてください：mcpServers ブロック、または 1 つのサーバーの項目。',
  "That is one server's entry. Give it a name.":
    'これは 1 つのサーバーの項目です。名前を付けてください。',
  "pi couldn't check the MCP servers.":
    'pi は MCP サーバーを確認できませんでした。',
  'Enter the command that starts the server.':
    'サーバーを起動するコマンドを入力してください。',
  "Enter the server's URL.": 'サーバーの URL を入力してください。',
  'A server called “{name}” exists already.':
    '「{name}」というサーバーはすでにあります。',
  'There are no servers in that JSON.': 'その JSON にはサーバーがありません。',
  '{names} exists already. Rename or remove it first.':
    '{names} はすでにあります。先に名前を変えるか削除してください。',
  '{names} exist already. Rename or remove them first.':
    '{names} はすでにあります。先に名前を変えるか削除してください。',
  "Signing in to {name} didn't finish.":
    '{name} へのサインインが完了しませんでした。',
  'Signing out of {name} failed.': '{name} からのサインアウトに失敗しました。',
  "{path} isn't plain JSON, so Trivium won't rewrite it. Edit it directly.":
    '{path} は素の JSON ではないため、Trivium は書き換えません。直接編集してください。',
  "“{id}” is one of pi's own providers. Choose another ID.":
    '「{id}」は pi 自身のプロバイダーです。別の ID を選んでください。',
  "The base URL isn't a valid URL.": 'ベース URL が有効な URL ではありません。',
  'The base URL must start with http:// or https://.':
    'ベース URL は http:// または https:// で始めてください。',
  'Every model needs an ID.': 'すべてのモデルに ID が必要です。',
  '{id} is listed twice.': '{id} が 2 回登録されています。',
  'models.json already has a provider called “{id}”.':
    'models.json にはすでに「{id}」というプロバイダーがあります。',
  "{id} isn't one of pi's own providers.":
    '{id} は pi 自身のプロバイダーではありません。',
  "Trivium can't ask {name} for its models. Add them by ID instead.":
    'Trivium は {name} にモデルを問い合わせられません。代わりに ID で追加してください。',
  'Log in to {name} first.': '先に {name} にログインしてください。',
  "{id} is one of {name}'s own models already.":
    '{id} はすでに {name} 自身のモデルです。',
  "Enter the endpoint's base URL first.":
    '先にエンドポイントのベース URL を入力してください。',
  "Couldn't list models from {url}: {error}":
    '{url} からモデルの一覧を取得できませんでした：{error}',
  '{url} answered, but listed no models.':
    '{url} から応答はありましたが、モデルがありませんでした。',
  "Couldn't stop {name}. Try again, or end it from Activity Monitor.":
    '{name} を停止できませんでした。もう一度試すか、アクティビティモニタで終了してください。',
  "Couldn't stop {name}. Try again, or end it from Task Manager.":
    '{name} を停止できませんでした。もう一度試すか、タスクマネージャーで終了してください。',
  'Open in split view': '分割ビューで開く',
  'click': 'クリック',
  'In split view': '分割ビューで表示中',
  'Sessions in split view': '分割ビューのセッション',
  'Close split view': '分割ビューを閉じる',
  'Close this pane': 'このペインを閉じる',
  'Resize split view': '分割ビューのサイズを変更',
  'Open here': 'ここで開く',
  'Open or close split view': '分割ビューを開く・閉じる',
  'Or drag a session from the sidebar into the window':
    'サイドバーからセッションをウィンドウにドラッグしても開けます',
  'That skill is no longer in this mode.':
    'そのスキルはこのモードにもうありません。',
  'Give the skill a name.': 'スキルに名前を付けてください。',
  "A skill's name can be at most {n} characters.":
    'スキル名は {n} 文字までです。',
  "Use lowercase letters, digits and single hyphens in a skill's name, such as release-notes.":
    'スキル名には英小文字、数字、単独のハイフンを使ってください（例: release-notes）。',
  'A skill needs a description: pi only loads skills that say when to use them.':
    'スキルには説明が必要です。pi はいつ使うかが書かれたスキルだけを読み込みます。',
  "A skill's description can be at most {n} characters.":
    'スキルの説明は {n} 文字までです。',
  "The frontmatter between the --- lines isn't valid YAML: {error}":
    '--- で囲まれたフロントマターが正しい YAML ではありません: {error}',
  'This mode already has a skill named {name}.':
    'このモードには {name} という名前のスキルがすでにあります。',
  "Only skills in this mode's own folder can be deleted here.":
    'ここで削除できるのは、このモードのフォルダにあるスキルだけです。',
  "The agent isn't told about it; it runs only when you type /skill:{name}.":
    'エージェントには知らされず、/skill:{name} と入力したときだけ実行されます。',
  'Manual': '手動',
  '{n} warning': '警告 {n} 件',
  '{n} warnings': '警告 {n} 件',
  'Replaces': '置き換え',
  'Warning': '警告',
  '{on} of {total} skills on': 'スキル {total} 個中 {on} 個がオン',
  'Skills': 'スキル',
  "Instructions the agent follows when a task calls for them. Code's own skills replace pi's skills of the same name.":
    'タスクに応じてエージェントが従う指示です。コード独自のスキルは、pi の同名のスキルを置き換えます。',
  'New skill': '新しいスキル',
  'Added {name}': '{name} を追加しました',
  'Delete {name}?': '{name} を削除しますか？',
  'Its folder goes to the Trash, with any scripts or files next to its SKILL.md.':
    'フォルダは SKILL.md の横にあるスクリプトやファイルごとゴミ箱に移動します。',
  'Deleted {name}': '{name} を削除しました',
  'New {mode} skill': '新しい{mode}スキル',
  'Code and the pi CLI share this skill, so a change here applies to both.':
    'このスキルは Code と pi CLI で共有されているため、ここでの変更は両方に反映されます。',
  'Only {mode} sessions load it. The agent reads the description to decide when to follow the instructions.':
    '{mode}のセッションだけが読み込みます。エージェントは説明を読んで、指示に従うかどうかを判断します。',
  'Skill text': 'スキルの本文',
  'The frontmatter between the {dashes} lines needs a {description}.':
    '{dashes} で囲まれたフロントマターには {description} が必要です。',
  'Lowercase letters, digits and hyphens. Run it yourself with {command}.':
    '英小文字、数字、ハイフン。{command} で自分で実行できます。',
  'Drafts release notes from merged changes. Use when the user asks for a changelog or release notes.':
    'マージされた変更からリリースノートを下書きします。変更履歴やリリースノートを求められたときに使います。',
  'What it does and when to use it, in a sentence or two.':
    '何をするか、いつ使うかを 1〜2 文で。',
  '# Release notes\n\n1. List the changes since the last release.\n2. Group them by what users will notice.\n3. …':
    '# リリースノート\n\n1. 前回のリリース以降の変更を一覧にする。\n2. ユーザーが気づく点ごとにまとめる。\n3. …',
  "Markdown. Scripts or references can sit next to it in the skill's folder; mention them by relative path.":
    'Markdown。スクリプトや参考資料はスキルのフォルダに一緒に置き、相対パスで参照できます。',
  'Delete skill': 'スキルを削除',
  'Create': '作成',
  "In Code's folder. Only Code loads it.":
    'コードのフォルダにあります。コードだけが読み込みます。',
  'From ~/.pi/agent/skills or ~/.agents/skills, loaded by Code and the pi CLI':
    '~/.pi/agent/skills または ~/.agents/skills から。Code と pi CLI が読み込みます',
  "From the project's .pi or .agents folder":
    'プロジェクトの .pi または .agents フォルダから',
  'From a pi package. Updating the package replaces it.':
    'pi パッケージから。パッケージを更新すると置き換えられます。',
  'Comes with Trivium in one of its packages. Updating Trivium replaces it.':
    'Trivium に同梱のパッケージに含まれています。Trivium を更新すると置き換えられます。',
  'Show in folder': 'フォルダで表示',
  'Skills only {mode} loads. The others stay where they come from.':
    '{mode}だけが読み込むスキルです。ほかのスキルは元の場所にあります。',
  '{mode} skills folder': '{mode}のスキルフォルダ',
  "That file isn't a zip archive.":
    'そのファイルは zip アーカイブではありません。',
  'That archive has too many files for a skill.':
    'このアーカイブはスキルとしてはファイルが多すぎます。',
  'That zip archive is damaged.': 'この zip アーカイブは壊れています。',
  'That archive has files that point outside it.':
    'このアーカイブには外部を指すファイルが含まれています。',
  'That archive is too large for a skill.':
    'このアーカイブはスキルとしては大きすぎます。',
  "That zip archive uses a compression Trivium can't read.":
    'この zip アーカイブは Trivium が読めない圧縮方式を使っています。',
  'That holds {n} skills. Add them one at a time.':
    '{n} 個のスキルが含まれています。1 つずつ追加してください。',
  "Add a skill's folder, its .md file, or a .zip of it.":
    'スキルのフォルダ、その .md ファイル、またはその .zip を追加してください。',
  "There's no SKILL.md in {name}.": '{name} に SKILL.md がありません。',
  "{name} is already in this mode's folder.":
    '{name} はすでにこのモードのフォルダにあります。',
  'Upload a skill': 'スキルをアップロード',
  "Copies it into {mode}'s skills folder to edit. Your copy replaces this one in {mode} only, and updates leave it alone.":
    '{mode}のスキルフォルダにコピーして編集します。コピーは{mode}でだけこのスキルを置き換え、更新しても上書きされません。',
  'Customize': 'カスタマイズ',
  'Replace {name}?': '{name} を置き換えますか？',
  '{mode} already has a skill named {name}. The one there now goes to the Trash.':
    '{mode}にはすでに {name} というスキルがあります。今あるものはゴミ箱に移動します。',
  'Replace': '置き換える',
  "A skill's .md file, or a .zip or .skill archive of its folder. Drop a folder here to add it as it is.":
    'スキルの .md ファイル、またはフォルダの .zip / .skill アーカイブ。フォルダはここにドロップするとそのまま追加できます。',
  'Upload': 'アップロード',
  "Drop a skill's folder, .md file or .zip here to add it. Turning a skill off here leaves it on in the pi CLI. Project skills come from {path}.":
    'スキルのフォルダ、.md ファイル、.zip をここにドロップすると追加できます。ここでスキルをオフにしても、pi CLI ではオンのままです。プロジェクトのスキルは {path} から読み込まれます。',
  'No skills yet. Create one, upload one, or drop a folder with a {file} here.':
    'スキルはまだありません。作成するか、アップロードするか、{file} を含むフォルダをここにドロップしてください。',
  "{mode} has no skills of its own yet, so its skills folder is empty. The skills below come from pi and Trivium's packages: Show in folder under Details opens each one's file, and Customize copies one here to edit.":
    '{mode}独自のスキルはまだないため、スキルフォルダは空です。以下のスキルは pi と Trivium のパッケージから読み込まれています。「詳細」の「フォルダで表示」で各ファイルを開け、「カスタマイズ」でこのモードにコピーして編集できます。',
  "PlantUML isn't installed or isn't on your PATH. Install it, or set PLANTUML_JAR to a plantuml.jar and have Java installed.":
    'PlantUML がインストールされていないか、PATH にありません。PlantUML をインストールするか、PLANTUML_JAR に plantuml.jar のパスを設定して Java をインストールしてください。',
  'PlantUML took too long to draw this diagram.':
    'PlantUML でこの図を描くのに時間がかかりすぎました。',
  "PlantUML couldn't draw this diagram.":
    'PlantUML でこの図を描けませんでした。',
  'The diagram came back empty.': '図の描画結果が空でした。',
  '{name} diagram': '{name} の図',
  "Couldn't draw this {name} diagram: {error}":
    'この {name} の図を描けませんでした: {error}',
  'Expand diagram': '図を拡大',
  'Expand': '拡大',
  'Download diagram': '図をダウンロード',
  'Download SVG': 'SVG をダウンロード',
  'Download PNG': 'PNG をダウンロード',
  'Open in side panel': 'サイドパネルで開く',
  'Open large': '大きく表示',
  'Copy source': 'ソースをコピー',
  "Couldn't make a PNG of this diagram.":
    'この図の PNG を作成できませんでした。',
  'Save diagram': '図を保存',
  'SVG image': 'SVG 画像',
  'PNG image': 'PNG 画像',
  'Zoom': 'ズーム',
  'Zoom in': '拡大',
  'Zoom out': '縮小',
  'Actual size': '実寸',
  'Fit to view': '画面に合わせる',
  'Drawing diagram…': '図を描いています…',
  "Moves a command still running after 10 minutes to the background, so the session carries on and the work isn't lost.":
    '10 分経っても実行中のコマンドをバックグラウンドに移します。セッションは続行でき、作業も失われません。',
  "Comes with Trivium. Turn it off if Code shouldn't have it.":
    'Trivium に付属しています。コードで不要ならオフにできます。',
  'API proxy': 'API プロキシ',
  'Lets other apps use the models you set up in Trivium, through an OpenAI- or Anthropic-style API on this computer.':
    'Trivium で設定したモデルを、このコンピューター上の OpenAI 形式または Anthropic 形式の API を通じてほかのアプリから使えるようにします。',
  'Server': 'サーバー',
  'Access': 'アクセス',
  "Each provider's login and key stay in Trivium. Apps connect with a key you create below.":
    '各プロバイダーのログイン情報とキーは Trivium の中に留まります。アプリは下で作成するキーで接続します。',
  'Run the proxy': 'プロキシを実行',
  'Running on port {port}, open to your network':
    'ポート {port} で実行中、ネットワークに公開',
  'Running on port {port}, on this computer only':
    'ポート {port} で実行中、このコンピューターのみ',
  "Couldn't start": '起動できませんでした',
  'On': 'オン',
  'Port': 'ポート',
  'From 1024 to 65535': '1024 から 65535',
  'OpenAI format': 'OpenAI 形式',
  'Anthropic format': 'Anthropic 形式',
  'Allow other devices on your network': 'ネットワーク上のほかのデバイスを許可',
  'Listens on every network this computer is on, over plain HTTP. Use it on networks you trust; your firewall may still block it.':
    'このコンピューターが接続しているすべてのネットワークで、暗号化されていない HTTP で待ち受けます。信頼できるネットワークでのみ使ってください。ファイアウォールが接続を遮断することもあります。',
  'Connect': '接続',
  'Give an app the base URL for the format it speaks, one of the keys below, and a model name.':
    'アプリには、使う形式のベース URL、下のキーのいずれか、モデル名を設定します。',
  'This computer has other addresses too: {list}':
    'このコンピューターにはほかのアドレスもあります: {list}',
  'This computer has no address on a network right now. Check its connection.':
    'このコンピューターには現在ネットワーク上のアドレスがありません。接続を確認してください。',
  'OpenAI base URL': 'OpenAI ベース URL',
  'For apps that ask for an OpenAI-compatible endpoint':
    'OpenAI 互換のエンドポイントを求めるアプリ向け',
  'Anthropic base URL': 'Anthropic ベース URL',
  'For apps that ask for an Anthropic endpoint, such as Claude Code':
    'Claude Code など、Anthropic のエンドポイントを求めるアプリ向け',
  'Copy {name}': '{name}をコピー',
  'API keys': 'API キー',
  "A key is shown in full only when it is made. Turn one off or remove it, and its app can't connect.":
    'キーの全体が表示されるのは作成時だけです。オフにするか削除すると、そのキーを使うアプリは接続できなくなります。',
  'No keys yet. Apps need one to connect.':
    'キーはまだありません。アプリの接続にはキーが必要です。',
  'Last used {when}': '最終使用: {when}',
  'Not used yet': '未使用',
  'Added {when}': '追加日: {when}',
  'Let {name} connect': '{name}の接続を許可',
  'Model names': 'モデル名',
  'Apps ask for a model as {form}, the way {path} lists them. Give a model another name for an app that asks for one of its own.':
    'アプリは {path} の一覧と同じ {form} の形でモデルを指定します。独自のモデル名で要求するアプリには、モデルに別名を付けてください。',
  "{n} model on offer: the one in Trivium's model picker.":
    '{n} 個のモデルを提供中: Trivium のモデル選択に表示されるものです。',
  "{n} models on offer: the ones in Trivium's model picker.":
    '{n} 個のモデルを提供中: Trivium のモデル選択に表示されるものです。',
  'Name an app asks for': 'アプリが要求する名前',
  'Name an app asks for, such as gpt-4o': 'アプリが要求する名前（例: gpt-4o）',
  'The model it stands for': '対応するモデル',
  'Add an API key': 'API キーを追加',
  'Copy your API key': 'API キーをコピー',
  'This is the only time Trivium shows the whole key. Paste it into the app that will connect. If you lose it, edit the key to give it a new value.':
    'Trivium がキーの全体を表示するのはこのときだけです。接続するアプリに貼り付けてください。なくした場合は、キーを編集して新しい値を設定できます。',
  'Give each app that connects its own key, so you can turn one off without disturbing the others.':
    '接続するアプリごとにキーを作っておくと、ほかに影響を与えずに 1 つだけオフにできます。',
  'Such as the app that will use it': '使用するアプリの名前など',
  'Key': 'キー',
  'Leave empty to keep the current key': '空欄なら現在のキーをそのまま使います',
  'Leave empty for Trivium to make one': '空欄なら Trivium が生成します',
  'Your own key can be 16 to 256 letters, digits, dots, dashes, underscores or tildes.':
    '独自のキーには、英字、数字、ドット、ハイフン、アンダースコア、チルダを 16〜256 文字で使えます。',
  'Remove key': 'キーを削除',
  'Clients that use this key can no longer connect. Requests already under way finish.':
    'このキーを使うクライアントは接続できなくなります。進行中のリクエストは最後まで処理されます。',
  'A key is 16 to 256 letters, digits, dots, dashes, underscores or tildes.':
    'キーは、英字、数字、ドット、ハイフン、アンダースコア、チルダの 16〜256 文字です。',
  'Give the key a name of up to 80 characters.':
    'キーに 80 文字以内の名前を付けてください。',
  'A model name is up to 200 characters, without spaces.':
    'モデル名は 200 文字以内で、空白は使えません。',
  'Choose the model {alias} stands for.':
    '{alias} に対応するモデルを選んでください。',
  'Add an API key first. Clients need one to connect.':
    '先に API キーを追加してください。クライアントの接続にはキーが必要です。',
  'Choose a port from 1024 to 65535.':
    '1024 から 65535 のポートを選んでください。',
  'Keep at least one format on.': '少なくとも 1 つの形式をオンにしてください。',
  'That key is gone.': 'そのキーはもうありません。',
  'The proxy keeps up to {n} keys. Remove one first.':
    'プロキシが保持できるキーは {n} 個までです。先に 1 つ削除してください。',
  'Another key is called “{name}” already.':
    '「{name}」という名前のキーがすでにあります。',
  'Another key has this value already.': 'この値を持つキーがすでにあります。',
  'Port {port} is in use by another app. Choose another port.':
    'ポート {port} はほかのアプリが使用中です。別のポートを選んでください。',
  "Each provider's login and key stay in Trivium. Apps connect without a key unless you require one.":
    '各プロバイダーのログイン情報とキーは Trivium の中に留まります。キーを必須にしない限り、アプリはキーなしで接続できます。',
  'Any device on your network can use your models, at your cost. Require an API key to choose which apps can.':
    'ネットワーク上のどのデバイスからもモデルを使え、費用はあなたの負担になります。使えるアプリを限定するには、API キーを必須にしてください。',
  'Require an API key': 'API キーを必須にする',
  'Only apps with one of the keys below can connect.':
    '下のキーのいずれかを持つアプリだけが接続できます。',
  "Off: requests need no key if they arrive with localhost or this computer's IP address as their Host, which a reverse proxy may rewrite it to. Those with another Host, or from other sites' web pages, are refused without one.":
    'オフ: Host が localhost またはこのコンピューターの IP アドレスで届いたリクエストには、キーは不要です。リバースプロキシが Host をこれらに書き換えることもあります。ほかの Host のリクエストと、ほかのサイトのウェブページからのリクエストは、キーがなければ拒否されます。',
  'Give an app the base URL for the format it speaks and a model name. If it insists on a key, any text will do.':
    'アプリには、使う形式のベース URL とモデル名を設定します。キーの入力が必要なアプリには、任意の文字列を入れてください。',
  'No key is required right now. These let in requests that arrive with another Host, and decide who can connect once you require one.':
    '現在キーは必須ではありません。ほかの Host で届いたリクエストはここにあるキーで接続でき、キーを必須にすると、接続できるアプリがこれらのキーで決まります。',
  'No keys yet. Apps can connect without one.':
    'キーはまだありません。アプリはキーなしで接続できます。',
  "No key is required right now, so removing this one may not keep its clients out: any whose requests arrive with localhost or this computer's IP address as their Host can still connect, including through a reverse proxy that rewrites it. To decide who can connect, turn on Require an API key.":
    '現在キーは必須ではないため、このキーを削除しても、使っているクライアントの接続を防げるとは限りません。Host が localhost またはこのコンピューターの IP アドレスで届くリクエストは、リバースプロキシが Host を書き換えた場合も含めて、引き続き接続できます。接続できるクライアントを限定するには、「API キーを必須にする」をオンにしてください。',
  'Every API key is off. Turn one on or add another first. Clients need one to connect.':
    'すべての API キーがオフです。先にいずれかをオンにするか、新しく追加してください。クライアントの接続にはキーが必要です。',
  'Every API key is off': 'すべての API キーがオフです',
  'Apps need a key that is on to connect. Turn on one of the keys below and try again, or add a new one now.':
    'アプリの接続には、オンになっているキーが必要です。下のキーのいずれかをオンにしてもう一度試すか、今すぐ新しいキーを追加してください。',
  'Add a key': 'キーを追加',
  'Every key is off, so no app can connect. Turn one on or add another.':
    'すべてのキーがオフのため、どのアプリも接続できません。いずれかをオンにするか、新しく追加してください。',
  "Another Trivium is changing the proxy's settings. Try again.":
    '別の Trivium がプロキシの設定を変更しています。もう一度お試しください。',
  "The proxy no longer requires an API key, so nothing was saved and it wasn't started. Close this and turn it on again to run it without one.":
    'プロキシは API キーを必要としなくなったため、何も保存されず、プロキシも起動していません。キーなしで実行するには、この画面を閉じてもう一度オンにしてください。',
  "The proxy's saved settings can't be read, so it refuses every request. If that goes on, change any option here to save them again.":
    'プロキシの保存済み設定を読み取れないため、すべてのリクエストを拒否しています。この状態が続く場合は、ここでいずれかのオプションを変更して設定を保存し直してください。',
  "The proxy's saved settings can't be read, so it refuses every request and nothing here can be changed: {error}":
    'プロキシの保存済み設定を読み取れないため、すべてのリクエストを拒否しており、ここでは何も変更できません: {error}',
  "The proxy couldn't listen on port {port}: {error}":
    'プロキシはポート {port} で待ち受けできませんでした: {error}',
  'Activity': 'アクティビティ',
  'Unknown subagent session': '不明なサブエージェントセッション',
  'Subagent tool history is unavailable.':
    'サブエージェントのツール履歴は利用できません。',
  'Subagent tool history exceeds the display limit.':
    'サブエージェントのツール履歴が表示上限を超えています。',
  'View agents': 'サブエージェントを表示',
  'View details': '詳細を表示',
  'Show subagent details': 'サブエージェントの詳細を表示',
  'Show all {n} steps': '全 {n} ステップを表示',
  'Loading tool history…': 'ツール履歴を読み込み中…',
  'Tool history will appear when this agent finishes.':
    'このエージェントが完了するとツール履歴が表示されます。',
  'Tool history is unavailable for this agent.':
    'このエージェントのツール履歴は利用できません。',
  'Click to open its session · Shift-click for a new window':
    'クリックでセッションを開く · Shift+クリックで新しいウィンドウ',
  'Its result arrives as its own message': '結果は別のメッセージとして届きます',
  'Completed': '完了',
  'Open main thread': 'メインスレッドを開く',
  '{n} file': '{n} 個のファイル',
  '{n}% context': 'コンテキスト {n}%',
  "This agent can't be stopped on its own. Stop the whole run instead.":
    'このエージェントだけを停止することはできません。実行全体を停止してください。',
  'Stopped before it finished': '完了する前に停止しました',
  '1 match': '1 件一致',
  '{n} matches': '{n} 件一致',
  'Amend last commit': '直前のコミットを修正',
  'Check out a branch before pushing.':
    'プッシュする前にブランチをチェックアウトしてください。',
  'Collapse all folders': 'すべてのフォルダーを折りたたむ',
  'Collapse all': 'すべて折りたたむ',
  'Commit all': 'すべてコミット',
  'Commit and push': 'コミットしてプッシュ',
  'Commit message': 'コミットメッセージ',
  'Commit {n}': '{n} 件をコミット',
  'Commits': 'コミット',
  'Committing and pushing': 'コミットしてプッシュ中',
  'Committing': 'コミット中',
  'Discard all changes': 'すべての変更を破棄',
  'Discard changes to {file}?': '{file} の変更を破棄しますか？',
  'Discard changes': '変更を破棄',
  'Discard': '破棄',
  'Discarding': '破棄中',
  'Draft a message from the staged changes and this session':
    'ステージした変更とこのセッションからメッセージを下書き',
  'Draft message': 'メッセージを下書き',
  'Drafting': '下書き中',
  'Drafting…': '下書き中…',
  'Drag to resize': 'ドラッグしてサイズを変更',
  'Every file in the project': 'プロジェクトのすべてのファイル',
  'Everything is staged.': 'すべてステージ済みです。',
  'Fetch': 'フェッチ',
  'Fetching': 'フェッチ中',
  'Files': 'ファイル',
  'Filter files by name': '名前でファイルを絞り込む',
  'Filter files': 'ファイルを絞り込む',
  'Has changes inside': '中に変更があります',
  'Ignored': '無視',
  'Initialize repository': 'リポジトリを初期化',
  'Initializing': '初期化中',
  'Link this session in commits': 'コミットにこのセッションをリンク',
  'Mark as resolved': '解決済みにする',
  'Mention in the message (@)': 'メッセージで言及 (@)',
  'Mention {file} in the message': 'メッセージで {file} に言及',
  'Mention lines {lines}': '{lines} 行目に言及',
  'Mention line {lines}': '{lines} 行目に言及',
  'Mention selected text': '選択したテキストに言及',
  'This selection is larger than 1 MB. Select less text.':
    '選択したテキストは 1 MB を超えています。もっと短い範囲を選択してください。',
  'Mention text on slide {slides}': 'スライド {slides} のテキストに言及',
  'Mention text on slides {slides}': 'スライド {slides} のテキストに言及',
  'Selected text': '選択したテキスト',
  'Slide {slides}': 'スライド {slides}',
  'Slides {slides}': 'スライド {slides}',
  'Lines {lines}': '{lines} 行目',
  'Line {lines}': '{lines} 行目',
  'Merge conflicts': 'マージの競合',
  'Message (Ctrl+Enter to commit on {branch})':
    'メッセージ（Ctrl+Enter で {branch} にコミット）',
  'Message (Ctrl+Enter to commit)': 'メッセージ（Ctrl+Enter でコミット）',
  'More commit actions': 'その他のコミット操作',
  'More git actions': 'その他の git 操作',
  'No commits yet.': 'まだコミットはありません。',
  'No file names match “{query}”.':
    '「{query}」に一致するファイル名はありません。',
  'Nothing to commit. The working tree matches the last commit.':
    'コミットするものはありません。作業ツリーは直前のコミットと同じです。',
  'Open session': 'セッションを開く',
  'Pick a model for this session first.':
    '先にこのセッションのモデルを選んでください。',
  'Publish this branch to the remote': 'このブランチをリモートに公開',
  'Publish': '公開',
  'Pull {n}': '{n} 件をプル',
  'Pull': 'プル',
  'Pull, push, fetch and compare': 'プル、プッシュ、フェッチ、比較',
  'Pulling': 'プル中',
  'Push {n}': '{n} 件をプッシュ',
  'Push': 'プッシュ',
  'Pushing': 'プッシュ中',
  'Resize {name}': '{name} のサイズを変更',
  'Session {id}': 'セッション {id}',
  'Session: {title}': 'セッション：{title}',
  'Show files git ignores, such as node_modules':
    'node_modules など git が無視するファイルを表示',
  'Showing the first {n} files.': '最初の {n} 個のファイルを表示しています。',
  'Showing the first {n} matches.': '最初の {n} 件の一致を表示しています。',
  'Source Control': 'ソース管理',
  'Stage all changes': 'すべての変更をステージ',
  'Stage': 'ステージ',
  'Staged': 'ステージ済み',
  'Staging': 'ステージ中',
  'Stop the run before discarding changes.':
    '変更を破棄する前に実行を停止してください。',
  'Stop the run before discarding': '破棄する前に実行を停止してください',
  'That is a folder, not a file.': 'これはファイルではなくフォルダーです。',
  'The agent is still working, so a commit now may take half-done edits.':
    'エージェントはまだ作業中のため、今コミットすると途中の編集が含まれることがあります。',
  'The model wrote no message.': 'モデルはメッセージを書きませんでした。',
  'There are no changes to describe.': '説明する変更がありません。',
  'This file is too large to show.': 'ファイルが大きすぎて表示できません。',
  'This folder has no files yet.':
    'このフォルダーにはまだファイルがありません。',
  'This folder is not a git repository.':
    'このフォルダーは git リポジトリではありません。',
  'This repository has no remote to push to.':
    'このリポジトリにはプッシュ先のリモートがありません。',
  'Undo last commit': '直前のコミットを取り消す',
  'Undoing': '取り消し中',
  'Unstage all': 'すべてのステージを解除',
  'Unstage': 'ステージを解除',
  'Unstaging': 'ステージ解除中',
  'Write a commit message first.': '先にコミットメッセージを書いてください。',
  'in {commit}': '{commit} 内',
  '{files} changed': '{files}を変更',
  '{files} · {changed} changed': '{files} · {changed} 件変更',
  "Changes that aren't staged are lost, and new files are deleted. This can't be undone.":
    'ステージしていない変更は失われ、新しいファイルは削除されます。元に戻せません。',
  "Changes that aren't staged are lost. This can't be undone.":
    'ステージしていない変更は失われます。元に戻せません。',
  "Discard {n} files' changes?": '{n} 個のファイルの変更を破棄しますか？',
  "Files are listed for a Code session's project.":
    'ファイルは Code セッションのプロジェクトで一覧表示されます。',
  "Only files in this session's project can be read here.":
    'ここではこのセッションのプロジェクト内のファイルだけを読めます。',
  "Pull the upstream's commits": '上流のコミットをプル',
  "Push this branch's commits": 'このブランチのコミットをプッシュ',
  "Source control works in a Code session's project.":
    'ソース管理は Code セッションのプロジェクトで使えます。',
  "That file isn't in this commit.": 'このコミットにそのファイルはありません。',
  "The first commit can't be undone.": '最初のコミットは取り消せません。',
  "This folder has no git repository. This session's edits still show here, each with its diff, and each can be reverted.":
    'このフォルダーには git リポジトリがありません。このセッションの編集はここに差分付きで表示され、それぞれ元に戻せます。',
  'Retry': '再試行',
  'Quit anyway': 'このまま終了',
  "Couldn't stop everything": 'すべては停止できませんでした',
  'Docker did not stop {names} in time. Quitting anyway leaves them running; Trivium checks them next time it opens.':
    'Docker が {names} を時間内に停止しませんでした。このまま終了すると実行中のまま残り、次に Trivium を開いたときに確認します。',
  'Trivium is quitting.': 'Trivium は終了しています。',
  'Launch': '起動',
  'Open {address}': '{address} を開く',
  'Hide command and log': 'コマンドとログを隠す',
  'Show command and log': 'コマンドとログを表示',
  'Starting {name}…': '{name} を起動中…',
  '{name} running': '{name} 実行中',
  '{name} exited ({code})': '{name} が終了 ({code})',
  "{name} didn't start": '{name} は起動しませんでした',
  'Launch {name}': '{name} を起動',
  'Choose a task from .vscode/tasks.json':
    '.vscode/tasks.json からタスクを選ぶ',
  'tasks.json has an error': 'tasks.json にエラーがあります',
  'Open at line {n}': '{n} 行目を開く',
  'Open tasks.json': 'tasks.json を開く',
  'No tasks to launch': '起動できるタスクがありません',
  'Add a shell task to .vscode/tasks.json. Launch reads tasks, not the debug configurations in .vscode/launch.json.':
    '.vscode/tasks.json に shell タスクを追加してください。起動はタスクを読み、.vscode/launch.json のデバッグ構成は読みません。',
  'Add a shell task to .vscode/tasks.json, and a docker-compose task for any database or cache it needs.':
    '.vscode/tasks.json に shell タスクを追加し、必要なデータベースやキャッシュには docker-compose タスクを追加してください。',
  'This tasks.json has no shell tasks.':
    'この tasks.json には shell タスクがありません。',
  '· {name} up': '· {name} 起動済み',
  'Starts {name} first': '先に {name} を起動',
  '1 other task hidden': 'ほか 1 個のタスクは非表示',
  '{n} other tasks hidden': 'ほか {n} 個のタスクは非表示',
  'Launch {name}?': '{name} を起動しますか？',
  '1 · {name} · Docker Compose': '1 · {name} · Docker Compose',
  'Compose files': 'Compose ファイル',
  'Env file': 'env ファイル',
  'None': 'なし',
  'Profiles': 'プロファイル',
  'All in the files': 'ファイル内のすべて',
  'Build images': 'イメージをビルド',
  'Yes': 'はい',
  'No': 'いいえ',
  '2 · {name} · Shell': '2 · {name} · シェル',
  '{name} · Shell': '{name} · シェル',
  'Shell': 'シェル',
  'Folder': 'フォルダー',
  'values hidden': '値は非表示',
  'Inherited': '引き継ぎ',
  'Asked before every launch, even in trusted projects.':
    '信頼済みのプロジェクトでも、起動のたびに確認します。',
  "Tasks you launch, and dev servers and watchers this session's commands leave running, show up here, to open or stop.":
    '起動したタスクと、このセッションのコマンドが実行したままにした開発サーバーやウォッチャーがここに表示され、開いたり停止したりできます。',
  "Quitting Trivium stops these. Docker's named volumes and their data are kept.":
    'Trivium を終了するとこれらは停止します。Docker の名前付きボリュームとそのデータは保持されます。',
  'Unknown': '不明',
  'Check again': 'もう一度確認',
  'Runs docker compose down. Named volumes and their data are kept.':
    'docker compose down を実行します。名前付きボリュームとそのデータは保持されます。',
  'Waiting for it to be healthy. You can keep working.':
    '正常になるのを待っています。作業は続けられます。',
  'up output': 'up の出力',
  'Container logs': 'コンテナーのログ',
  'Waits for its infrastructure': 'インフラを待っています',
  'Exited with code {code}': 'コード {code} で終了',
  'No output yet.': 'まだ出力はありません。',
  'another session': '別のセッション',
  'Stop {name} for 2 sessions?': '2 個のセッションの {name} を停止しますか？',
  'Stop {name} for {n} sessions?':
    '{n} 個のセッションの {name} を停止しますか？',
  '{sessions} use it too, and their apps lose it. Its containers and network are removed; named volumes and their data are kept.':
    '{sessions} も使っていて、そのアプリも使えなくなります。コンテナーとネットワークは削除され、名前付きボリュームとそのデータは保持されます。',
  'Stop for both': '両方で停止',
  'Stop for all': 'すべてで停止',
  'The launch setup has a mistake': '起動の設定に誤りがあります',
  'Edit setup': '設定を編集',
  '1 · {name} · Docker': '1 · {name} · Docker',
  '2 · {name}': '2 · {name}',
  'Nothing added': '追加なし',
  'Stops its containers. Data in its volumes is kept.':
    'コンテナーを停止します。ボリュームのデータは保持されます。',
  '{sessions} use it too, and their apps lose it. Saved data is kept.':
    '{sessions} も使っていて、そのアプリも使えなくなります。保存されたデータは保持されます。',
  'Project folder': 'プロジェクトフォルダー',
  'Restart {name}?': '{name} を再起動しますか？',
  'this session': 'このセッション',
  'Edit {file}': '{file} を編集',
  'Something stopped': '停止したものがあります',
  'Stop {name}': '{name} を停止',
  'starting': '起動中',
  '{file} has a mistake': '{file} に誤りがあります',
  'Close others': '他を閉じる',
  'Close tabs to the right': '右側のタブを閉じる',
  'Middle-click': '中クリック',
  'New tab': '新しいタブ',
  '1 change': '1 件の変更',
  '{n} changes': '{n} 件の変更',
  'Go to a file or address': 'ファイルまたはアドレスへ移動',
  'Preview {address}': '{address} をプレビュー',
  'No file in the project matches “{query}”.':
    '「{query}」に一致するファイルはプロジェクトにありません。',
  'Looking through the project…': 'プロジェクトを検索中…',
  '{keys} to choose': '{keys} で選択',
  '{key} to open': '{key} で開く',
  '{key} to clear': '{key} でクリア',
  'Views': 'ビュー',
  'Open': '開いています',
  'Recently closed': '最近閉じたタブ',
  'Reopen': '開き直す',
  'Terminal': 'ターミナル',
  'Restart terminal': 'ターミナルを再起動',
  'A shell in the project folder': 'プロジェクトフォルダーのシェル',
  'Process exited with code {code}. Press Enter to start a new shell.':
    'プロセスがコード {code} で終了しました。Enter で新しいシェルを開始します。',
  'Add to message': 'メッセージに追加',
  'Clear': 'クリア',
  'Run this script in the page?\n\n{expression}':
    'このスクリプトをページで実行しますか？\n\n{expression}',
  'Open this page in the browser?\n\n{url}':
    'このページをブラウザーで開きますか？\n\n{url}',
  'Open a browser outside Trivium?\n\n{command}\n\nThe agent can use the Browser tab in the side panel instead.':
    'Trivium の外でブラウザーを開きますか？\n\n{command}\n\nエージェントは代わりにサイドパネルの「ブラウザー」タブを使えます。',
  'Browser': 'ブラウザー',
  'Open in your browser': '既定のブラウザーで開く',
  'Developer tools': '開発者ツール',
  'Clear browsing data…': '閲覧データを消去…',
  'Clear browsing data?': '閲覧データを消去しますか？',
  'Clear logs and caches?': 'ログとキャッシュを消去しますか？',
  "Recorded proxy requests, the logs of finished background commands, the usage cache and the Browser's cache are deleted. Sessions, settings, keys and sign-ins are kept. This can't be undone.":
    '記録したプロキシのリクエスト、終了したバックグラウンドコマンドのログ、使用量のキャッシュ、ブラウザーのキャッシュを削除します。セッション、設定、キー、サインインは残ります。元に戻すことはできません。',
  'Logs and caches cleared': 'ログとキャッシュを消去しました',
  'Logs and caches': 'ログとキャッシュ',
  'Proxy requests, background command logs, the usage cache and the Browser cache':
    'プロキシのリクエスト、バックグラウンドコマンドのログ、使用量のキャッシュ、ブラウザーのキャッシュ',
  'Clear…': '消去…',
  'Every Browser tab is signed out of every site, and what pages stored and cached is deleted.':
    'すべての「ブラウザー」タブがすべてのサイトからサインアウトし、ページが保存・キャッシュしたデータは削除されます。',
  'Browsing data cleared': '閲覧データを消去しました',
  'Back': '戻る',
  'Forward': '進む',
  'Type an address, such as localhost:5173':
    'アドレスを入力（例: localhost:5173）',
  'Address': 'アドレス',
  'The agent is using this page': 'エージェントがこのページを使用中です',
  'Agent': 'エージェント',
  "This page didn't load": 'このページを読み込めませんでした',
  'Pages you open here, the agent can use too. It opens pages here when it tests your app, and you can watch it work.':
    'ここで開いたページはエージェントも使えます。エージェントはアプリをテストするときにここでページを開くので、作業の様子を見られます。',
  'New page': '新しいページ',
  'Pages you and the agent can use': 'あなたとエージェントが使えるページ',
  '1 page open': '1 ページを開いています',
  '{n} pages open': '{n} ページを開いています',
  'Open {address} in Browser': '{address} を「ブラウザー」で開く',
  'Let the agent fill in your saved sign-in for this page?':
    'このページに保存したサインイン情報をエージェントに入力させますか？',
  '{keys} · {n} not set': '{keys} · {n} 個が未設定',
  '{keys} · all set': '{keys} · すべて設定済み',
  'Delete the sign-in for {site}?': '{site} のサインインを削除しますか？',
  'Its environment variables stay as they are.': '環境変数はそのまま残ります。',
  'Delete site': 'サイトを削除',
  'Browser sign-ins': 'ブラウザーのサインイン',
  'The agent fills these into pages in the Browser tab that match the site. Trivium keeps each value in an environment variable and never shows it to the model.':
    'エージェントは、「ブラウザー」タブでサイトに一致するページにこれらを入力します。Trivium は各値を環境変数に保持し、モデルには一切見せません。',
  'Add site': 'サイトを追加',
  'No sites yet. Add one to let the agent sign in for you.':
    'サイトはまだありません。追加すると、エージェントが代わりにサインインできます。',
  'Saving writes each value to your user environment variables. Trivium reads them again before it fills a page, so a change you make elsewhere applies without a restart.':
    '保存すると、各値をユーザー環境変数に書き込みます。Trivium はページに入力する前に読み直すので、ほかの場所での変更も再起動なしで反映されます。',
  "Trivium can't save environment variables on this system. Set them where your shell reads them, then restart Trivium.":
    'このシステムでは Trivium は環境変数を保存できません。シェルが読み込む場所で設定してから、Trivium を再起動してください。',
  '{name} is a system variable, set for everyone on this computer, so Trivium leaves it as it is.':
    '{name} はこのコンピューターのすべてのユーザーに設定されたシステム変数なので、Trivium は変更しません。',
  'Regex': '正規表現',
  'Domain': 'ドメイン',
  'Enter a host such as example.com, without https:// or a path.':
    'example.com のようなホストを、https:// やパスを付けずに入力してください。',
  "This isn't a regular expression yet.": 'まだ正しい正規表現ではありません。',
  'Another site already uses this.': 'ほかのサイトがすでにこれを使っています。',
  'Match pages by': 'ページの照合方法',
  'Regular expression': '正規表現',
  'Try an address': 'アドレスで試す',
  "Can't try it yet": 'まだ試せません',
  'Matches': '一致します',
  "Doesn't match": '一致しません',
  'Tested against the whole address. Only https pages, or http on this computer, ever get a value.':
    'アドレス全体で照合します。値が入力されるのは https のページか、このコンピューター上の http のページだけです。',
  'Covers the site and its subdomains, such as app.example.com. Add a port, as in localhost:5173, for that port only.':
    'サイトとそのサブドメイン（app.example.com など）が対象です。localhost:5173 のようにポートを付けると、そのポートだけが対象になります。',
  'Variable': '変数',
  'Value': '値',
  'Secret': 'シークレット',
  'Add field': 'フィールドを追加',
  'A secret goes only into a password field.':
    'シークレットはパスワード欄にだけ入力されます。',
  'A system variable is set for everyone on this computer. Change it in Windows settings.':
    'システム変数はこのコンピューターのすべてのユーザーに設定されています。Windows の設定で変更してください。',
  'this field': 'このフィールド',
  'Use letters, digits and underscores, not starting with a digit.':
    '英字、数字、アンダースコアを使い、数字で始めないでください。',
  'Set for everyone on this computer':
    'このコンピューターのすべてのユーザーに設定',
  'Value of {name}, a system variable': '{name} の値（システム変数）',
  'Value of {name}': '{name} の値',
  'Hide value': '値を隠す',
  'Show value': '値を表示',
  '{key} is secret': '{key} はシークレット',
  'Remove {key}': '{key} を削除',
  '{key} is already a key of this site. Each key names one thing the agent can fill in.':
    '{key} はすでにこのサイトのキーです。各キーは、エージェントが入力できる項目を 1 つずつ表します。',
  "Programs need {name} to run, so it can't hold a sign-in. Name a variable of your own.":
    '{name} はプログラムの実行に必要なため、サインイン情報には使えません。自分用の変数名を付けてください。',
  "{name} already exists, so other programs may use it. Once saved, Trivium's terminals no longer see it, and a value changed here changes for them too.":
    '{name} はすでに存在するため、ほかのプログラムが使っている可能性があります。保存すると Trivium のターミナルからは見えなくなり、ここで値を変更するとそれらのプログラムにも反映されます。',
  "{name} already exists, so other programs may use it. Once saved, Trivium's terminals no longer see it.":
    '{name} はすでに存在するため、ほかのプログラムが使っている可能性があります。保存すると Trivium のターミナルからは見えなくなります。',
  'Could not load releases: {error}': 'リリースを読み込めませんでした: {error}',
  'Wait for the version being installed to finish.':
    'インストール中のバージョンが完了するまでお待ちください。',
  'Trivium {version} is not one of the previous releases.':
    'Trivium {version} は以前のリリースに含まれていません。',
  'Restart to switch versions?': '再起動してバージョンを切り替えますか？',
  'Switch and restart': '切り替えて再起動',
  'Hide': '非表示',
  'Release notes': 'リリースノート',
  'Switch': '切り替え',
  'Go back to one of the five releases before this one.':
    'このバージョンより前の 5 つのリリースのいずれかに戻します。',
  'Asking GitHub for the releases before this one…':
    'このバージョンより前のリリースを GitHub に問い合わせています…',
  'Your settings, sessions and projects stay as they are.':
    '設定、セッション、プロジェクトはそのまま残ります。',
  'There are no earlier releases to go back to.':
    '戻れる以前のリリースはありません。',
  'Previous versions': '以前のバージョン',
  'Automatic checks still offer newer versions. Turn off Check automatically to stay on an older one.':
    '自動確認では引き続き新しいバージョンが案内されます。古いバージョンを使い続けるには「自動で確認」をオフにしてください。',
  'Switch to an earlier release': '以前のリリースに切り替える',
  'Trivium downloads {version}, quits and opens it. Settings added after {version} are kept but unused until you update again.':
    'Trivium は {version} をダウンロードし、終了してから開きます。{version} より後に追加された設定は保持されますが、再びアップデートするまで使われません。',
  'Trivium is running from source. Check out an earlier tag with git instead.':
    'Trivium はソースから実行されています。代わりに git で以前のタグをチェックアウトしてください。',
  'Setup': '設定',
  'Requests': 'リクエスト',
  'Request': 'リクエスト',
  'Response': 'レスポンス',
  'Provider request': 'プロバイダーへのリクエスト',
  'Provider response': 'プロバイダーのレスポンス',
  'Closed by the app': 'アプリが切断',
  'Body view': '本文の表示',
  'Pretty': '整形',
  'Raw': '生データ',
  'Combined': '結合',
  'The stream put together as one response':
    'ストリームを 1 つのレスポンスにまとめて表示',
  'Only the first {size} of it is kept.':
    '先頭の {size} だけを保持しています。',
  'Empty': '空',
  'Body': '本文',
  'Nothing has been sent back yet.': 'まだ何も返していません。',
  'Nothing was sent back.': '何も返しませんでした。',
  'as sent': '送信したまま',
  'This request was answered without a provider.':
    'このリクエストにはプロバイダーを使わずに応答しました。',
  "The provider's own key and sign-in aren't recorded.":
    'プロバイダー自身のキーとサインイン情報は記録されません。',
  'Payload': 'ペイロード',
  'as pi sent it': 'pi が送信したまま',
  'pi sent nothing yet.': 'pi はまだ何も送信していません。',
  'The provider has not answered yet.': 'プロバイダーはまだ応答していません。',
  'Events': 'イベント',
  '{n} event': '{n} 件のイベント',
  '{n} events': '{n} 件のイベント',
  "pi reports no events of this provider's reply.":
    'pi はこのプロバイダーの応答のイベントを報告しません。',
  'This request is no longer kept.': 'このリクエストはもう保持されていません。',
  'Key: {name}': 'キー：{name}',
  'From {address}': '送信元 {address}',
  'First byte {time}': '最初のバイトまで {time}',
  'Request details': 'リクエストの詳細',
  'from the provider': 'プロバイダーから',
  'Streamed': 'ストリーミング',
  'Copy as cURL': 'cURL としてコピー',
  'No requests yet': 'まだリクエストはありません',
  'No requests recorded': '記録されたリクエストはありません',
  'Requests show here as apps send them.':
    'アプリが送信したリクエストがここに表示されます。',
  'Turn on Record requests in Setup to see what apps send through the proxy, what went to the provider, and what came back.':
    '「設定」で「リクエストを記録」をオンにすると、アプリがプロキシ経由で送った内容、プロバイダーに送られた内容、返ってきた内容を確認できます。',
  'Filter requests': 'リクエストを絞り込む',
  'Errors': 'エラー',
  'Time': '時刻',
  'Time taken': '所要時間',
  'Size': 'サイズ',
  'No requests match.': '一致するリクエストはありません。',
  'Record requests': 'リクエストを記録',
  'Turns on with the proxy. Keeps the last 200 model requests on this computer, with their prompts and replies, until you clear them. Keys are masked.':
    'プロキシをオンにすると一緒にオンになります。モデルへのリクエストを直近 200 件、プロンプトと返答ごとこのコンピューターに保存し、消去するまで保持します。キーは伏せられます。',
  'Find': '検索',
  'Find in {name}': '{name}内を検索',
  'Find in conversation': '会話内を検索',
  '{n} of {total}': '{total} 件中 {n} 件目',
  'No matches': '一致なし',
  'Previous match': '前の一致',
  'Next match': '次の一致',
  'Close find': '検索を閉じる',
  'Expand all': 'すべて展開',
  '1 item': '1 項目',
  '{n} items': '{n} 項目',
  '1 key': '1 キー',
  '{n} keys': '{n} キー',
  'Show {n} more characters': 'さらに {n} 文字を表示',
  'Goes back to an earlier point': '以前の地点に戻った',
  'Previous request': '前のリクエスト',
  'Next request': '次のリクエスト',
  'One bar per request, as tall as the tokens it sent':
    'リクエストごとに 1 本のバー。高さは送信したトークン数',
  'Request {n}, {status}': 'リクエスト {n}、{status}',
  'Height: tokens sent. Red failed, amber refused or closed.':
    '高さ：送信したトークン数。赤は失敗、琥珀色は拒否または切断。',
  'Stop reason': '停止理由',
  'First byte': '最初のバイト',
  'Reply': '返信',
  'Messages': 'メッセージ',
  '{n} earlier message': 'それ以前のメッセージ {n} 件',
  '{n} earlier messages': 'それ以前のメッセージ {n} 件',
  'System prompt': 'システムプロンプト',
  'Tool': 'ツール',
  'Tool result': 'ツールの結果',
  '{n} image': '画像 {n} 枚',
  '{n} images': '画像 {n} 枚',
  '{n} header': 'ヘッダー {n} 件',
  '{n} headers': 'ヘッダー {n} 件',
  'Tokens in': '入力トークン',
  'In': '入力',
  'Took': '所要',
  '{size} sent': '送信 {size}',
  '{size} back': '受信 {size}',
  'Requests without messages to group, such as ones turned away':
    'まとめるメッセージのないリクエスト（受け付けなかったものなど）',
  'Let an agent read the requests': 'エージェントにリクエストを読ませる',
  "Paste this into your agent's instructions, and it can look up what it sent and got back.":
    'これをエージェントの指示に貼り付けると、送ったものと返ってきたものを調べられるようになります。',
  'Copy prompt': 'プロンプトをコピー',
  'Tokens out': '出力トークン',
  'Conversations': '会話',
  'Not part of a conversation': '会話に属さないもの',
  'Tokens in, newest': '最新の入力トークン',
  'Copy conversation id': '会話 ID をコピー',
  'Filter by path, model, status or stop reason':
    'パス、モデル、ステータス、停止理由で絞り込む',
  'By conversation': '会話ごと',
  'All requests': 'すべてのリクエスト',
  'Group requests by': 'リクエストのグループ化に使う項目',
  'One per line, tried in order: a body path such as metadata.trace_id, or header: and a header name. Requests that carry none are grouped by their history.':
    '1 行に 1 つ、上から順に試します：metadata.trace_id のような本文のパス、または header: とヘッダー名。どれも含まないリクエストはメッセージ履歴でグループ化します。',
  "{line} isn't a body path like metadata.trace_id or a header like header:x-session-id.":
    '{line} は metadata.trace_id のような本文のパスでも、header:x-session-id のようなヘッダーでもありません。',
  '{n} request': '{n} 件のリクエスト',
  '{n} requests': '{n} 件のリクエスト',
  'Live': '進行中',
  'Group': 'グループ',
  "It isn't valid JSON.": '有効な JSON ではありません。',
  'It has no "boards" object.': '"boards" オブジェクトがありません。',
  "This canvas can't be drawn": 'このキャンバスは表示できません',
  '{problem} Show its source to fix it.':
    '{problem}ソースを表示して修正してください。',
  'Nothing on this canvas yet': 'このキャンバスにはまだ何もありません',
  'Its boards go under "boards" in the file, each an HTML page beside it.':
    'ボードはファイルの "boards" に書きます。各ボードは同じフォルダーにある HTML ページです。',
  'Design canvas': 'デザインキャンバス',
  'Use this': 'これを使う',
  'Use {title}': '「{title}」を使う',
  'You pick': 'おまかせ',
  'Ask for a change': '変更を依頼',
  'Show the canvas': 'キャンバスを表示',
  'Designing': 'デザイン中',
  'Open {name} on its own': '{name} を単独で開く',
  '{title} (no file {file})': '{title}（ファイル {file} がありません）',
  'Write a message to rewrite first.':
    '先に書き直すメッセージを入力してください。',
  'Helper model': '補助モデル',
  'Names sessions, rewrites prompts and suggests next steps':
    'セッション名の作成、プロンプトの書き直し、次の一手の提案に使います',
  "The session's model": 'セッションのモデル',
  'Rewritten': '書き直し済み',
  'Undo rewrite': '書き直しを元に戻す',
  'Rewrite again': 'もう一度書き直す',
  'Rewriting…': '書き直し中…',
  'Rewrite prompt': 'プロンプトを書き直す',
  'Cancel rewrite ({key})': '書き直しをキャンセル（{key}）',
  'Wait for the rewrite, or press {key} to cancel it':
    '書き直しが終わるまでお待ちください。{key} でキャンセルできます',
  '“{ref}” is not a branch or tag of this repository.':
    '「{ref}」はこのリポジトリのブランチでもタグでもありません。',
  '{base} and {compare} share no history, so they never split. Compare them tip to tip.':
    '{base} と {compare} には共通の履歴がないため、分岐点がありません。先端どうしで比較してください。',
  'Compare with {branch}': '{branch} と比較',
  'This is {branch}.': '現在のブランチが {branch} です。',
  'Check out a branch to compare it.':
    '比較するにはブランチをチェックアウトしてください。',
  'Compare branches…': 'ブランチを比較…',
  'There are no branches to compare yet.':
    '比較できるブランチがまだありません。',
  'current': '現在',
  'default': 'デフォルト',
  'Branches': 'ブランチ',
  'Remote branches': 'リモートブランチ',
  'Tags': 'タグ',
  'What {compare} adds since it split from {base}, as a pull request would show it.':
    '{compare} が {base} から分岐して以降に加えた変更です。プルリクエストと同じ見え方です。',
  'Every difference between {base} and {compare}, what only {base} has too.':
    '{base} と {compare} のすべての違いです。{base} にしかない変更も含みます。',
  'Nothing to compare: {base} and {compare} point at the same commit.':
    '比較するものはありません。{base} と {compare} は同じコミットを指しています。',
  '{compare} adds nothing since it split from {base}.':
    '{compare} は {base} から分岐して以降、何も加えていません。',
  'No files differ between {base} and {compare}.':
    '{base} と {compare} の間で異なるファイルはありません。',
  'Since they split': '分岐点から',
  'What one adds to the other, as a pull request shows':
    '一方が他方に加えた変更（プルリクエストと同じ）',
  'Tip to tip': '先端どうし',
  'Every difference, what only the base has too':
    'すべての違い（基準にしかない変更も含む）',
  'Compare branches': 'ブランチの比較',
  'Back to changes': '変更に戻る',
  'Compare again': 'もう一度比較',
  'Base': '基準',
  'Compare': '比較対象',
  'Swap base and compare': '基準と比較対象を入れ替え',
  'Changed files': '変更されたファイル',
  'Comparing…': '比較中…',
  'No changed file matches that name.':
    'その名前に一致する変更ファイルはありません。',
  'Goal': '目標',
  'Pause': '一時停止',
  'Resume': '再開',
  'Edit goal': '目標を編集',
  'Clear goal': '目標を消去',
  'Updating the goal': '目標を更新中',
  'Waiting for Plan mode': 'Plan モードの終了を待機中',
  'It goes on once you accept a plan or leave Plan mode.':
    'プランを承認するか Plan モードを終了すると続行します。',
  'Waiting for background work': 'バックグラウンド作業を待機中',
  'It goes on when a subagent or command reports back.':
    'サブエージェントまたはコマンドの結果が届くと続行します。',
  'Continuing {count} of {total}': '続行 {count}/{total} 回目',
  'The agent ended its turn before the goal was reached, so Trivium asked it to go on.':
    '目標の達成前にエージェントがターンを終えたため、Trivium が続行を指示しました。',
  'Paused after an error': 'エラーのため一時停止',
  'Paused at the limit': '上限に達して一時停止',
  'Trivium continued it {count} times in a row. Resume to go on.':
    'Trivium が {count} 回連続で続行しました。「再開」で続けられます。',
  'You stopped the run. Resume to go on.':
    '実行を停止しました。「再開」で続けられます。',
  'Its run ended before the goal was reached. Resume to go on.':
    '目標の達成前に実行が終了しました。「再開」で続けられます。',
  'It came with the fork. Resume to work toward it here as well.':
    'フォーク元から引き継いだ目標です。「再開」でこのセッションでも取り組みます。',
  'Keep working toward the goal.': '目標に向けて作業を続けてください。',
  '/goal clear takes no attachments. Remove them first.':
    '/goal clear に添付ファイルは使えません。先に削除してください。',
  'Say what to work toward: /goal <objective>':
    '目標を入力してください：/goal <目標>',
  "A goal can't start with “/”.": '目標を「/」で始めることはできません。',
  'Contrast with “{color}”: {ratio} to 1':
    '「{color}」とのコントラスト：{ratio}:1',
  'Hue': '色相',
  'Vividness': '鮮やかさ',
  'Lightness': '明るさ',
  'Hex': '16 進数',
  'Enter six digits, like {example}':
    '{example} のように 6 桁で入力してください',
  'Not used. Text would disappear into its background.':
    '使用されていません。文字が背景に溶け込んでしまいます。',
  'Hard to see. Aim for {min} to 1.':
    '見えにくい色です。{min}:1 以上を目安にしてください。',
  'Hard to read. Aim for {min} to 1.':
    '読みにくい色です。{min}:1 以上を目安にしてください。',
  'Fix': '修正',
  'hard to see': '見えにくい',
  'hard to read': '読みにくい',
  "Trivium can't read it.": 'Trivium で読み取れません。',
  '“{mode}” needs a color for “{name}”.':
    '「{mode}」に「{name}」の色が必要です。',
  'It has no colors for “{name}”.': '「{name}」の色がありません。',
  '“{name}” is “{value}”. It needs six digits, like “{example}”.':
    '「{name}」が「{value}」になっています。「{example}」のように 6 桁で指定してください。',
  'There is no color called “{name}”. theme.schema.json lists them all.':
    '「{name}」という色はありません。すべての色は theme.schema.json に載っています。',
  'The text in “{mode}” is too close to its background to read.':
    '「{mode}」の文字が背景に近すぎて読めません。',
  'Change the colors of the Trivium app by editing {file}. First read theme.schema.json in the same folder: it lists every color and what it is for. Set both light and black, and keep text at a contrast of 4.5 to 1 or more. Trivium shows the new colors when you save the file. To keep them as a preset too, save a copy in the themes folder beside it, named after the preset. What I want: ':
    '{file} を編集して、Trivium アプリの色を変更してください。まず同じフォルダの theme.schema.json を読んでください。すべての色とその用途が載っています。light と black の両方を設定し、文字のコントラストは 4.5:1 以上にしてください。ファイルを保存すると、新しい色がすぐに反映されます。プリセットとしても残す場合は、隣の themes フォルダにプリセット名を付けたコピーを保存してください。希望する内容：',
  'Preset name': 'プリセット名',
  'Trivium already has a preset with this name. Choose another.':
    '同じ名前のプリセットが Trivium にすでにあります。別の名前にしてください。',
  "This name can't be a file name. Use up to 40 characters, without {characters} or a dot at the start or end.":
    'この名前はファイル名に使えません。40 文字以内で、{characters} を含めず、先頭と末尾にピリオドを付けないでください。',
  'You already have “{name}”. Saving replaces it.':
    '「{name}」はすでにあります。保存すると置き換えられます。',
  'The theme file has a mistake on line {line}':
    'テーマファイルの {line} 行目に誤りがあります',
  'The theme file has a mistake': 'テーマファイルに誤りがあります',
  'Trivium keeps your last working colors until the file is fixed.':
    'ファイルが直るまで、Trivium は最後に使えた色を保ちます。',
  'Restore last working colors': '最後に使えた色に戻す',
  'Your unsaved colors were replaced.':
    '保存していない色が置き換えられました。',
  '“{name}” was replaced.': '「{name}」を置き換えました。',
  '“{name}” was deleted. Its colors stay until you pick others.':
    '「{name}」を削除しました。別の色を選ぶまで、その色のままです。',
  "Use Trivium's color": 'Trivium の色を使う',
  'Back to Auto': '自動に戻す',
  'Presets': 'プリセット',
  'Start from one, or save your own colors as another.':
    'プリセットから始めるか、自分の色を新しいプリセットとして保存できます。',
  'Delete “{name}”': '「{name}」を削除',
  'Save as preset': 'プリセットとして保存',
  'Not shown because of a mistake in the file: {files}':
    'ファイルに誤りがあるため表示していません：{files}',
  'Colors': '色',
  'Pick four, and the rest follow. Light and Black have their own.':
    '4 色を選ぶと、残りの色もそれに合わせて変わります。ライトとブラックは別々に設定できます。',
  'Colors for': '色の対象',
  '{n} more colors': 'ほか {n} 色',
  '{n} set by you. The rest follow the four above.':
    '{n} 色を設定済み。残りは上の 4 色に合わせて変わります。',
  'All follow the four above.': 'すべて上の 4 色に合わせて変わります。',
  '{n} hard to read': '{n} 色が読みにくい',
  'Theme file': 'テーマファイル',
  'Every color above is saved here. Any agent or editor can change it, and Trivium updates when the file is saved. Your presets are in the themes folder beside it.':
    '上のすべての色がここに保存されます。どのエージェントやエディターからでも変更でき、ファイルを保存すると Trivium に反映されます。プリセットは隣の themes フォルダにあります。',
  'Copy instructions for an agent': 'エージェントへの指示をコピー',
  'Preview of a conversation in these colors': 'この配色での会話のプレビュー',
  'Fix pasted text': '貼り付けたテキストを修正',
  'Add a test': 'テストを追加',
  'Tidy the build': 'ビルドを整理',
  'Why does pasted text break?': '貼り付けたテキストが壊れるのはなぜ？',
  'The reader split it in two. Fixed in {file}.':
    'リーダーが 2 つに分割していました。{file} で修正しました。',
  '1 file not saved': '1 個のファイルが未保存',
  'Text': '文字',
  'Surfaces and lines': '面と線',
  'Changes and warnings': '変更と警告',
  'Main color': 'メインカラー',
  'Buttons, links and switches': 'ボタン、リンク、スイッチ',
  'Everything you read': '画面の文字全般',
  'Behind the conversation and settings': '会話と設定の背景',
  'Window frame': 'ウィンドウの枠',
  'The title bar and sidebar': 'タイトルバーとサイドバー',
  'Links': 'リンク',
  'Links and selected rows': 'リンクと選択中の行',
  'Button labels': 'ボタンの文字',
  'Text on the main color': 'メインカラーの上の文字',
  'Secondary text': '補助の文字',
  'File names and details': 'ファイル名と詳細',
  'Muted text': '控えめな文字',
  'Hints and descriptions': 'ヒントと説明',
  'Faint text': '薄い文字',
  'Placeholders': 'プレースホルダー',
  'Sidebar text': 'サイドバーの文字',
  'Session names in the sidebar': 'サイドバーのセッション名',
  'Sidebar labels': 'サイドバーのラベル',
  'Group names and icons in the sidebar': 'サイドバーのグループ名とアイコン',
  'Selection': '選択',
  'Your messages, selected rows and inline code':
    '自分のメッセージ、選択中の行、インラインコード',
  'Panels and trays': 'パネルとトレイ',
  'Hover': 'ホバー',
  'Rows and tabs under the pointer': 'ポインターの下の行とタブ',
  'Borders': '枠線',
  'Boxes and inputs': 'ボックスと入力欄',
  'Card outline': 'カードの輪郭',
  'The line around the conversation': '会話を囲む線',
  'Dividers': '区切り線',
  'Lines between rows': '行の間の線',
  'Progress track': '進行状況の背景',
  'The unfilled part of progress rings': '進行状況リングの未達成部分',
  'Marker': 'マーカー',
  'Status dots': '状態を示す点',
  'Behind dialogs': 'ダイアログの背後',
  'The shade under an open dialog': '開いたダイアログの下の影',
  'Added lines and success': '追加行と成功',
  'Added background': '追加の背景',
  'Behind added lines': '追加行の背景',
  'Page background': 'ページの背景',
  'Added lines': '追加行',
  'Removed lines': '削除行',
  'Removed lines and errors': '削除行とエラー',
  'Removed background': '削除の背景',
  'Behind removed lines': '削除行の背景',
  'Warnings': '警告',
  'Warning background': '警告の背景',
  'Behind warnings': '警告の背景',
  'Keywords': 'キーワード',
  'const, return and import in code': 'コード内の const、return、import',
  'Strings': '文字列',
  'Text in quotes in code': 'コード内の引用符で囲まれた文字',
  'Constants': '定数',
  'Numbers, true and false in code': 'コード内の数値、true、false',
  'Comments': 'コメント',
  'Comments in code': 'コード内のコメント',
  'Names': '名前',
  'Functions and classes in code': 'コード内の関数とクラス',
  'HTML and XML tags in code': 'コード内の HTML と XML のタグ',
  '{used} of {total}': '{used} / {total}',
  'ChatGPT plan': 'ChatGPT プラン',
  'ChatGPT shows your limits only on its own usage page.':
    'ChatGPT の上限は、ChatGPT の使用量ページでのみ確認できます。',
  'Daily budget': '1 日の予算',
  'Daily limit': '1 日の上限',
  'Weekly budget': '週間予算',
  'Weekly limit': '週間上限',
  'Monthly budget': '月間予算',
  'Monthly limit': '月間上限',
  'Total budget': '予算の総額',
  'Key limit': 'キーの上限',
  'Daily free requests': '1 日の無料リクエスト',
  'Resets in {left}': '{left} 後にリセット',
  'Manage usage at {name}': '{name} で使用量を管理',
  'Limits': '上限',
  'How much of each plan or key is used, as its provider reports it.':
    '各プランやキーの使用状況を、プロバイダーの報告どおりに表示します。',
  'Used': '使用済み',
  'Resets': 'リセット',
  'None of the providers you use report their limits.':
    'お使いのプロバイダーに、上限を報告するものはありません。',
  "Each check goes only to the provider itself, with the login or key saved in pi. Providers that don't report their limits aren't listed.":
    '確認の際は、pi に保存されたログインまたはキーを使ってそのプロバイダーにのみ接続します。上限を報告しないプロバイダーは表示されません。',
  '{name} limits': '{name} の上限',
  'Resets {time}, in {left}': '{time} にリセット（あと {left}）',
  'Manage usage': '使用量を管理',
  'All limits': 'すべての上限',
  'Used up': '使い切りました',
  '{label}: {amount}': '{label}：{amount}',
  '{percent} used': '{percent} 使用済み',
  "couldn't check": '確認できませんでした',
  "Couldn't check. Figures from {time}":
    '確認できませんでした。{time} 時点の値です',
  "Couldn't check": '確認できませんでした',
  'Checked just now': 'たった今確認',
  'Checked {n} min ago': '{n} 分前に確認',
  'Checked at {time}': '{time} に確認',
  'Other agents': 'ほかのエージェント',
  "Run sessions with any agent that supports the Agent Client Protocol (ACP). Each uses its own sign-in, tools and permissions, so Trivium's rules, such as blocking .env files, don't apply.":
    'Agent Client Protocol（ACP）に対応するエージェントでセッションを実行できます。サインイン、ツール、権限はそれぞれ独自のものを使うため、.env ファイルのブロックなど Trivium のルールは適用されません。',
  'No other agents yet.': 'ほかのエージェントはまだありません。',
  'Add agent': 'エージェントを追加',
  'Downloading…': 'ダウンロード中…',
  'Ready': '準備完了',
  "Can't start": '起動できません',
  'Sign in to {agent}': '{agent} にサインイン',
  "This agent signs in through a terminal. This window closes when it's done.":
    'このエージェントはターミナルでサインインします。完了するとこのウィンドウは閉じます。',
  'Exited with code {code}. Press Enter to try again, or Esc to close.':
    'コード {code} で終了しました。Enter で再試行、Esc で閉じます。',
  'Its sessions stay here to read. To go on with one, add the agent again.':
    'セッションは残り、引き続き読めます。続けるには、エージェントを追加し直してください。',
  'Add an agent': 'エージェントを追加',
  'ACP Registry': 'ACP Registry',
  'Search agents': 'エージェントを検索',
  'Search {count} agents': '{count} 個のエージェントを検索',
  'Add {name}': '{name} を追加',
  'Nothing matches. Trivium can look for it and add it.':
    '一致するものがありません。Trivium が探して追加できます。',
  'Ask Trivium': 'Trivium に頼む',
  'Which agent?': 'どのエージェントですか？',
  'Its name, or a link to it': '名前またはリンク',
  'An install command or a folder on this computer works too. Trivium finds out how to start the agent in a new session, and asks you before it adds it.':
    'インストール用のコマンドや、このコンピュータのフォルダでもかまいません。Trivium が新しいセッションで起動方法を調べ、追加する前に確認します。',
  'Trivium needs a model of its own for this. Add one in Settings → Models and logins.':
    'これには Trivium 自身のモデルが必要です。「設定 → モデルとログイン」で追加してください。',
  'Add {name} to Trivium and start it?\n\n{command}':
    '{name} を Trivium に追加して起動しますか？\n\n{command}',
  'Adding': '追加中',
  'Add this agent to Trivium, so that I can run sessions on it:':
    'このエージェントを Trivium に追加して、セッションを実行できるようにしてください：',
  'It has to speak the Agent Client Protocol (ACP) over stdio, by itself or through an adapter. Find the command that starts it that way:':
    'エージェント自身、またはアダプターを通じて、stdio で Agent Client Protocol（ACP）を話せる必要があります。そのように起動するコマンドを見つけてください：',
  'Be sure which agent I mean. If more than one fits, ask me.':
    'どのエージェントのことかを確かめてください。当てはまるものが複数あれば、私に聞いてください。',
  "Look it up in the ACP Registry, {url}. If it's there, stop and tell me to add it from there in Settings → Agent → Add agent, so that Trivium can keep it up to date.":
    'ACP Registry（{url}）で探してください。載っていれば、そこで止めて、「設定 → エージェント → エージェントを追加」でそこから追加するよう私に伝えてください。そうすれば Trivium が最新に保てます。',
  "Go by its makers' own documentation and code, not by articles about it. If only someone else's adapter gives it ACP, ask me before you use that.":
    '紹介記事ではなく、開発元のドキュメントとコードを根拠にしてください。第三者のアダプターでしか ACP に対応できない場合は、使う前に私に聞いてください。',
  'See whether it is on this computer already. If not, prefer a command that needs no installation, such as npx or uvx, and ask me before you install anything.':
    'このコンピュータにすでにあるかを確かめてください。なければ、npx や uvx のようにインストールのいらないコマンドを優先し、何かをインストールする前に私に聞いてください。',
  "Add it with the {tool} tool, which starts it and says whether that worked. If it didn't, find out why, fix the command and add it again under the same name.":
    '{tool} ツールで追加してください。ツールがエージェントを起動し、うまくいったかを伝えます。失敗したら原因を調べ、コマンドを直して、同じ名前でもう一度追加してください。',
  "Don't ask me for keys or passwords, and don't put any in the command. At the end, tell me briefly what you added, who publishes it and what is left for me to do, such as signing in, or which API key to enter in Settings → Agent → Edit → Environment.":
    'キーやパスワードを私に聞いたり、コマンドに書いたりしないでください。最後に、追加したもの、その提供元、そして私が行うこと（サインインや、「設定 → エージェント → 編集 → 環境変数」に入力する API キーなど）を簡潔に教えてください。',
  'From the ACP Registry, an open list of agents. Adding one downloads it and runs it on this computer.':
    'エージェントの公開リスト、ACP Registry から。追加すると、ダウンロードしてこのコンピュータで実行します。',
  'My agent': 'マイエージェント',
  'The command that starts the agent in ACP mode, run without a shell. {home} is your home folder.':
    'エージェントを ACP モードで起動するコマンド。シェルを通さずに実行します。{home} はホームフォルダです。',
  'Options': 'オプション',
  'What this agent offers. New sessions start with these.':
    'このエージェントが提供する項目。新しいセッションはこの設定で始まります。',
  'Remove agent': 'エージェントを削除',
  'Takes tasks from Trivium': 'Trivium からタスクを受ける',
  "In a session on Trivium's own agent, ask for {agent} by name and it works as a subagent. It sees the task and your project, and uses its own plan.":
    'Trivium 自身のエージェントのセッションで {agent} を名前で指定すると、サブエージェントとして働きます。タスクとプロジェクトの内容が渡り、エージェント自身のプランを使います。',
  'Give {agent} this task?\n\n{task}':
    '{agent} にこのタスクを任せますか？\n\n{task}',
  'Version {version}, from the ACP Registry':
    'バージョン {version}（ACP Registry から）',
  'Search {agent} models': '{agent} のモデルを検索',
  'Work with {agent}': '{agent} と一緒に作業',
  'Queue a message for after this run': 'この実行の後に送るメッセージを入力',
  "{agent} can't read images.": '{agent} は画像を読めません。',
  'It reads the whole conversation, except thinking.':
    '思考を除く会話全体を読みます。',
  '{to} remembers its own part. Only about {limit} tokens can be handed over, so it gets {kept} of the {total} messages and steps since.':
    '{to} は自分が担当した部分を覚えています。引き継げるのは約 {limit} トークンまでなので、その後の {total} 件のメッセージとステップのうち {kept} 件を受け取ります。',
  '{to} remembers its own part and gets the {total} messages and steps since. They fit the limit of about {limit} tokens.':
    '{to} は自分が担当した部分を覚えていて、その後の {total} 件のメッセージとステップを受け取ります。約 {limit} トークンの上限に収まります。',
  'Only about {limit} tokens can be handed over, so {to} gets {kept} of {total} messages and steps: your first request, the latest messages and the last changes.':
    '引き継げるのは約 {limit} トークンまでなので、{to} は {total} 件のメッセージとステップのうち {kept} 件を受け取ります。最初の依頼、最新のメッセージ、最後の変更が優先されます。',
  'All {total} messages and steps fit the limit of about {limit} tokens. Thinking and images are left out.':
    '{total} 件のメッセージとステップは、すべて約 {limit} トークンの上限に収まります。思考と画像は渡しません。',
  'Long ones are shortened: {n}.': '長いものは短縮されます：{n} 件。',
  'It can look up the rest in a file.': '残りはファイルで確認できます。',
  '{to} has no memory of the conversation above, and gets it with your next message':
    '{to} は上の会話を覚えていません。次のメッセージと一緒に渡されます',
  '{to} had no memory of the conversation above, and was given it':
    '{to} は上の会話を覚えていなかったため、内容を渡しました',
  'Your next message hands this conversation over from {from} to {to}':
    '次のメッセージで、この会話を {from} から {to} に引き継ぎます',
  'Conversation above handed over from {from} to {to}':
    '上の会話を {from} から {to} に引き継ぎました',
  "{to} asks for permission by its own rules. Trivium's don't apply to it, and .env files aren't blocked.":
    '{to} は独自のルールで許可を求めます。Trivium のルールは適用されず、.env ファイルもブロックされません。',
  'wait for the run to finish, or stop it':
    '実行が終わるのを待つか、停止してください',
  'Subagents or commands of this session still work in the background. Wait for them, or stop them, before another agent takes over.':
    'このセッションのサブエージェントかコマンドが、まだバックグラウンドで動いています。別のエージェントに引き継ぐ前に、終わるのを待つか停止してください。',
  'Wait for the run to finish, or stop it, before another agent takes over.':
    '別のエージェントに引き継ぐ前に、実行が終わるのを待つか停止してください。',
  "{agent} doesn't know the messages above":
    '{agent} は上のメッセージを知りません',
  'Retrying sends your message again at the end. Files stay as they are.':
    '再試行すると、メッセージを最後にもう一度送ります。ファイルはそのままです。',
  'Deleting': '削除中',
  'Moving': '移動中',
  'Searching': '検索中',
  'Using a tool': 'ツールを使用中',
  'Let {agent} run this command?\n\n{command}':
    '{agent} にこのコマンドの実行を許可しますか？\n\n{command}',
  'Let {agent} edit this file?\n\n{path}':
    '{agent} にこのファイルの編集を許可しますか？\n\n{path}',
  'Let {agent} edit these files?\n\n{path}':
    '{agent} にこれらのファイルの編集を許可しますか？\n\n{path}',
  'Let {agent} delete this file?\n\n{path}':
    '{agent} にこのファイルの削除を許可しますか？\n\n{path}',
  'Let {agent} do this?\n\n{what}':
    '{agent} に次の操作を許可しますか？\n\n{what}',
  'That agent is no longer in Settings.':
    'そのエージェントはもう設定にありません。',
  "The ACP Registry doesn't have that agent any more.":
    'そのエージェントはもう ACP Registry にありません。',
  "The ACP Registry can't be reached: {error}":
    'ACP Registry に接続できません：{error}',
  'It lists no agent this computer can run.':
    'このコンピュータで実行できるエージェントが載っていません。',
  'The download is not served over HTTPS.':
    'ダウンロードが HTTPS で提供されていません。',
  'Give the agent a name.': 'エージェントに名前を付けてください。',
  'Enter the command that starts the agent.':
    'エージェントを起動するコマンドを入力してください。',
  'An agent called “{name}” exists already. Choose another name.':
    '「{name}」というエージェントはすでにあります。別の名前を選んでください。',
  "It needs Node.js, which isn't on this computer.":
    'Node.js が必要ですが、このコンピュータにはありません。',
  "It needs uv, which isn't on this computer.":
    'uv が必要ですが、このコンピュータにはありません。',
  "{command} isn't on this computer.":
    'このコンピュータに {command} はありません。',
  "It didn't answer within {seconds} seconds.":
    '{seconds} 秒以内に応答がありませんでした。',
  'It speaks version {version} of ACP, which Trivium does not.':
    'ACP のバージョン {version} を使っていますが、Trivium は対応していません。',
  'It stopped with code {code}.': 'コード {code} で停止しました。',
  "It started, but didn't say what it offers.":
    '起動しましたが、何を提供するかの応答がありませんでした。',
  'Signing in took too long. Try again.':
    'サインインに時間がかかりすぎました。もう一度お試しください。',
  "{agent} doesn't sign in through a terminal.":
    '{agent} はターミナルでのサインインに対応していません。',
  'It stopped at its limit of tokens for one reply.':
    '1 回の返信のトークン上限に達して停止しました。',
  'It stopped at its limit of steps for one message.':
    '1 件のメッセージのステップ上限に達して停止しました。',
  'It refused to answer this message.':
    'このメッセージへの回答を拒否しました。',
  '{agent} took too long to open the session.':
    '{agent} がセッションを開くのに時間がかかりすぎました。',
  'Sign in to {agent} in Settings → Agent, then try again.':
    '設定 → エージェントで {agent} にサインインしてから、もう一度お試しください。',
  '{agent} is no longer in Trivium. Add it again in Settings → Agent to go on with this session.':
    '{agent} はもう Trivium にありません。このセッションを続けるには、設定 → エージェントで追加し直してください。',
  '{agent} takes one message at a time. Wait for it to finish.':
    '{agent} が一度に受け取れるメッセージは 1 件です。終わるまでお待ちください。',
  "Sessions on another agent can't be forked.":
    'ほかのエージェントのセッションは分岐できません。',
  '{agent} has no /{command} command.':
    '{agent} に /{command} コマンドはありません。',
  'Pick a helper model in Settings → Agent first.':
    '先に設定 → エージェントで補助モデルを選んでください。',
  'Switch branch': 'ブランチを切り替え',
  'Start the worktree from': 'ワークツリーの開始元',
  'Start from': '開始元',
  'from {branch}': '{branch} から',
  'in a worktree': '別のワークツリーで使用中',
  'Checked out in {path}': '{path} でチェックアウト済み',
  'Create {name} from {branch}': '{branch} から {name} を作成',
  'Find a branch': 'ブランチを検索',
  'Find or create a branch': 'ブランチを検索または作成',
  'An agent is working in this folder. You can switch when it finishes.':
    'このフォルダではエージェントが作業中です。終わると切り替えられます。',
  'Switching': '切り替え中',
  'Stash your changes to switch?': '変更をスタッシュして切り替えますか？',
  'Switching to {branch} would overwrite your changes to 1 file.':
    '{branch} に切り替えると、1 個のファイルの変更が上書きされます。',
  'Switching to {branch} would overwrite your changes to {n} files.':
    '{branch} に切り替えると、{n} 個のファイルの変更が上書きされます。',
  'Trivium can stash it and offer it back when you return to {branch}.':
    'Trivium でスタッシュしておき、{branch} に戻ったときに復元できます。',
  'Trivium can stash all {n} changed files and offer them back when you return to {branch}.':
    '変更した {n} 個のファイルをすべて Trivium でスタッシュしておき、{branch} に戻ったときに復元できます。',
  'Stash and switch': 'スタッシュして切り替え',
  'Stashed 1 file from {branch}.':
    '{branch} の 1 個のファイルをスタッシュしました。',
  'Stashed {n} files from {branch}.':
    '{branch} の {n} 個のファイルをスタッシュしました。',
  '{branch} has 1 stashed file.':
    '{branch} にスタッシュしたファイルが 1 個あります。',
  '{branch} has {n} stashed files.':
    '{branch} にスタッシュしたファイルが {n} 個あります。',
  'Some restored files conflict with {branch}. Resolve them in Source Control. The stash is kept.':
    '復元したファイルの一部が {branch} と競合しています。ソース管理で解決してください。スタッシュは残してあります。',
  'Switch to {branch} to restore its stashed files.':
    'スタッシュしたファイルを復元するには、{branch} に切り替えてください。',
  'The files stashed on {branch} are gone.':
    '{branch} でスタッシュしたファイルはもうありません。',
} satisfies Record<string, string>;
