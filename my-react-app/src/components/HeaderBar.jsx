/**
 * - 最上方的導覽列
 * - 標題
 * - 即時同步狀態燈
 * - 深色/淺色切換按鈕
 * - 分享按鈕
 */

export default function HeaderBar({
  isDark,
  isSynced,
  onToggleTheme,
  onCopyShareLink,
}) {
  return (
    <header
      className={`sticky top-0 z-40 shadow-md transition-colors duration-200 ${isDark ? 'bg-gray-800 text-white border-b border-gray-700' : 'bg-white text-gray-800 border-b border-gray-200'}`}
    >
      <div className="max-w-4xl mx-auto px-4 py-3 flex justify-between items-center">
        <div className="flex items-center space-x-2">
          <i
            className={`fa-solid fa-feather text-xl ${isDark ? 'text-green-400' : 'text-green-600'}`}
          ></i>
          <h1 className="font-bold text-lg tracking-wide">羽球對戰即時看板</h1>
        </div>
        <div className="flex items-center space-x-2">
          <span
            className={`text-xs px-2.5 py-1 rounded-full border flex items-center space-x-1.5 ${
              isDark
                ? 'bg-gray-900 text-green-400 border-green-500'
                : 'bg-green-50 text-green-700 border-green-300'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full animate-pulse ${isDark ? 'bg-green-400' : 'bg-green-500'}`}
            ></span>
            <span className="hidden sm:inline">
              {isSynced ? '即時同步中' : '連線中'}
            </span>
          </span>

          {/* 深色 / 淺色背景切換按鈕 */}
          <button
            type="button"
            onClick={onToggleTheme}
            title={isDark ? '切換為淺色白底模式' : '切換為深色暗黑模式'}
            className={`text-xs px-2.5 py-1.5 rounded-lg flex items-center space-x-1 font-medium border shadow-sm transition ${
              isDark
                ? 'bg-gray-700 hover:bg-gray-600 text-yellow-300 border-gray-600'
                : 'bg-gray-100 hover:bg-gray-200 text-gray-700 border-gray-300'
            }`}
          >
            <i className={`fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`}></i>
            <span>{isDark ? '白底' : '黑底'}</span>
          </button>

          <button
            type="button"
            onClick={onCopyShareLink}
            className={`text-xs px-2.5 py-1.5 rounded-lg flex items-center space-x-1 font-medium border shadow-sm transition ${
              isDark
                ? 'bg-gray-700 hover:bg-gray-600 text-gray-100 border-gray-600'
                : 'bg-gray-100 hover:bg-gray-200 text-gray-700 border-gray-300'
            }`}
          >
            <i
              className={`fa-solid fa-share-nodes ${isDark ? 'text-blue-400' : 'text-blue-600'}`}
            ></i>
            <span>分享</span>
          </button>
        </div>
      </div>
    </header>
  );
}
