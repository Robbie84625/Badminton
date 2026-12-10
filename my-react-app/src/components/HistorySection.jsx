/**
 * 已對戰組合紀錄元件
 * - 顯示已完成場次總數
 * - 依場次順序條列對戰組合與完成時間
 */
export default function HistorySection({ isDark, sortedHistory }) {
  return (
    <section
      className={`rounded-2xl p-5 transition-colors duration-200 ${
        isDark
          ? 'bg-gray-800 shadow-lg border border-gray-700'
          : 'bg-white shadow-sm border border-gray-200'
      }`}
    >
      <div className="flex justify-between items-center mb-3">
        <div className="flex items-center space-x-2">
          <i
            className={`fa-solid fa-clock-rotate-left ${
              isDark ? 'text-green-400' : 'text-green-600'
            }`}
          ></i>
          <h2
            className={`font-bold text-base ${
              isDark ? 'text-gray-100' : 'text-gray-800'
            }`}
          >
            已對戰組合紀錄
          </h2>
        </div>
        <span className="text-xs text-gray-400">{`共 ${sortedHistory.length} 場`}</span>
      </div>

      <div className="space-y-2">
        {sortedHistory.length === 0 ? (
          <div
            className={`py-6 text-center text-xs ${
              isDark ? 'text-gray-500' : 'text-gray-400'
            }`}
          >
            尚無任何已完成的對戰紀錄
          </div>
        ) : (
          sortedHistory.map((h, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                isDark
                  ? 'bg-gray-900 border-gray-700'
                  : 'bg-gray-50 border-gray-200'
              }`}
            >
              <div className="flex items-center space-x-2">
                <span
                  className={`font-bold px-2 py-0.5 rounded-md text-[11px] ${
                    isDark
                      ? 'bg-gray-700 text-gray-200'
                      : 'bg-gray-200 text-gray-700'
                  }`}
                >
                  第 {h.matchNumber} 場
                </span>
                <span className="text-gray-400 text-[11px]">{h.time}</span>
              </div>
              <div
                className={`font-bold ${
                  isDark ? 'text-gray-200' : 'text-gray-800'
                }`}
              >
                <span className={isDark ? 'text-blue-400' : 'text-blue-600'}>
                  {h.teamANames.join(' & ')}
                </span>
                <span
                  className={`mx-2 font-normal ${
                    isDark ? 'text-gray-500' : 'text-gray-400'
                  }`}
                >
                  VS
                </span>
                <span
                  className={isDark ? 'text-yellow-400' : 'text-yellow-600'}
                >
                  {h.teamBNames.join(' & ')}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
