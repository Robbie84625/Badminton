import { useState, useRef } from 'react';

/**
 * 球員名冊與出勤管理元件
 * - 球員列表（顯示已出賽、連打、連休統計）
 * - 行內修改名字（含 Enter 確認 / Esc 取消）
 * - 在場 / 不在場狀態切換
 * - 批次新增球員輸入框
 */
export default function RosterSection({
  isDark,
  players,
  activePlayers,
  playerStatsMap,
  onBatchAddPlayers,
  onUpdatePlayerName,
  onChangePlayerStatus,
}) {
  const [showAddBox, setShowAddBox] = useState(false);
  const [batchAddText, setBatchAddText] = useState('');

  const [editingPlayerId, setEditingPlayerId] = useState(null);
  const [editingName, setEditingName] = useState('');

  const editInputRef = useRef(null);
  const batchTextareaRef = useRef(null);

  const openBatchAddBox = () => {
    setShowAddBox(true);
    setTimeout(() => {
      batchTextareaRef.current?.focus();
    }, 50);
  };

  const handleConfirmBatchAdd = () => {
    onBatchAddPlayers(batchAddText, () => {
      setBatchAddText('');
      setShowAddBox(false);
    });
  };

  const startEditingPlayer = (player) => {
    setEditingPlayerId(player.id);
    setEditingName(player.name);
    setTimeout(() => {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }, 30);
  };

  const cancelEditingPlayer = () => {
    setEditingPlayerId(null);
    setEditingName('');
  };

  const handleConfirmUpdateName = (id) => {
    onUpdatePlayerName(
      id,
      editingName,
      () => {
        setEditingPlayerId(null);
        setEditingName('');
      },
      () => {
        editInputRef.current?.focus();
      }
    );
  };

  return (
    <section
      className={`rounded-2xl p-4 sm:p-5 transition-colors duration-200 ${
        isDark
          ? 'bg-gray-800 shadow-lg border border-gray-700'
          : 'bg-white shadow-sm border border-gray-200'
      }`}
    >
      <div className="mb-3">
        <h2
          className={`font-bold text-base ${
            isDark ? 'text-gray-100' : 'text-gray-800'
          }`}
        >
          球員名冊與出勤管理
        </h2>
        <p className="text-xs text-gray-400">
          點擊左側鉛筆圖示可修改名字；點擊下方「+ 新增球員」可批次加入新成員
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr
              className={`text-xs text-gray-400 border-b pb-2 ${
                isDark ? 'border-gray-700' : 'border-gray-100'
              }`}
            >
              <th className="py-2 font-medium pl-1">球員名稱</th>
              <th className="py-2 font-medium text-center px-1">已出賽</th>
              <th className="py-2 font-medium text-center px-1">連打</th>
              <th className="py-2 font-medium text-center px-1">連休</th>
              <th className="py-2 font-medium text-right pr-1">出勤狀態</th>
            </tr>
          </thead>
          <tbody
            className={`divide-y ${
              isDark ? 'divide-gray-700' : 'divide-gray-100'
            }`}
          >
            {players.length === 0 ? (
              <tr>
                <td
                  colSpan="5"
                  className={`py-6 text-center text-xs ${
                    isDark ? 'text-gray-500' : 'text-gray-400'
                  }`}
                >
                  尚無球員，請點擊下方「+ 新增球員」批次輸入今日名單。
                </td>
              </tr>
            ) : (
              players.map((p) => {
                const isActive = p.status === 'active';
                const isEditing = editingPlayerId === p.id;
                const {
                  realPlayed = 0,
                  realCPlay = 0,
                  realCRest = 0,
                } = playerStatsMap[p.id] || {};

                return (
                  <tr
                    key={p.id}
                    className={`transition ${
                      isDark
                        ? 'hover:bg-gray-700 hover:bg-opacity-50'
                        : 'hover:bg-gray-50'
                    }`}
                  >
                    <td className="py-2">
                      <div className="flex items-center space-x-1.5">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              title="確認改名"
                              onClick={() => handleConfirmUpdateName(p.id)}
                              className="w-7 h-7 shrink-0 bg-green-500 hover:bg-green-400 text-gray-900 rounded-md transition shadow-sm flex items-center justify-center"
                            >
                              <i className="fa-solid fa-check text-xs"></i>
                            </button>
                            <input
                              ref={editInputRef}
                              type="text"
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleConfirmUpdateName(p.id);
                                } else if (e.key === 'Escape') {
                                  cancelEditingPlayer();
                                }
                              }}
                              className={`w-24 sm:w-32 font-bold px-2 py-1 rounded-md border border-green-500 focus:outline-none transition ${
                                isDark
                                  ? 'text-white bg-gray-900'
                                  : 'text-gray-800 bg-white'
                              }`}
                            />
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              title="修改名字"
                              onClick={() => startEditingPlayer(p)}
                              className={`w-7 h-7 shrink-0 rounded-md transition flex items-center justify-center ${
                                isDark
                                  ? 'text-gray-500 hover:text-green-400 active:bg-gray-700'
                                  : 'text-gray-300 hover:text-green-600 active:bg-green-50'
                              }`}
                            >
                              <i className="fa-solid fa-pen text-[11px]"></i>
                            </button>
                            <span
                              className={`font-bold py-1 max-w-[96px] sm:max-w-[140px] truncate select-none ${
                                isDark ? 'text-gray-100' : 'text-gray-800'
                              }`}
                            >
                              {p.name}
                            </span>
                          </>
                        )}
                      </div>
                    </td>
                    <td
                      className={`py-2 text-center font-bold px-1 ${
                        isDark ? 'text-green-400' : 'text-green-600'
                      }`}
                    >
                      {realPlayed}
                    </td>
                    <td className="py-2 text-center px-1">
                      {realCPlay > 0 ? (
                        <span
                          className={`font-bold px-2 py-0.5 rounded-full text-xs ${
                            isDark
                              ? 'bg-yellow-900 text-yellow-300 border border-yellow-600'
                              : 'bg-yellow-100 text-yellow-800'
                          }`}
                        >
                          {realCPlay}
                        </span>
                      ) : (
                        <span
                          className={isDark ? 'text-gray-600' : 'text-gray-300'}
                        >
                          0
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-center px-1">
                      {realCRest > 0 ? (
                        <span
                          className={`font-bold px-2 py-0.5 rounded-full text-xs ${
                            isDark
                              ? 'bg-blue-900 text-blue-300 border border-blue-600'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {realCRest}
                        </span>
                      ) : (
                        <span
                          className={isDark ? 'text-gray-600' : 'text-gray-300'}
                        >
                          0
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right pr-1">
                      <button
                        type="button"
                        onClick={() =>
                          onChangePlayerStatus(p.id, isActive ? 'absent' : 'active')
                        }
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                          isDark
                            ? isActive
                              ? 'bg-gray-900 text-green-400 border-green-600 hover:bg-green-900/30'
                              : 'bg-gray-900 text-gray-400 border-gray-600 hover:bg-gray-700'
                            : isActive
                              ? 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100'
                              : 'bg-gray-100 text-gray-600 border-gray-300 hover:bg-gray-200'
                        }`}
                      >
                        {isActive ? '🟢 在場' : '⚪ 離場'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 批次新增球員 */}
      <div
        className={`mt-3 pt-3 border-t border-dashed ${
          isDark ? 'border-gray-700' : 'border-gray-200'
        }`}
      >
        {!showAddBox ? (
          <button
            type="button"
            onClick={openBatchAddBox}
            className={`w-full py-2.5 rounded-xl border-2 border-dashed text-xs font-bold flex items-center justify-center space-x-1.5 transition ${
              isDark
                ? 'border-gray-600 hover:border-green-500 hover:bg-gray-700 text-green-400'
                : 'border-green-300 hover:border-green-500 hover:bg-green-50 text-green-700'
            }`}
          >
            <i className="fa-solid fa-plus"></i>
            <span>新增球員（批次輸入）</span>
          </button>
        ) : (
          <div
            className={`p-3 rounded-xl border ${
              isDark
                ? 'bg-gray-900 border-gray-700'
                : 'bg-gray-50 border-green-200'
            }`}
          >
            <div className="flex justify-between items-center mb-1.5">
              <label
                className={`text-xs font-bold ${
                  isDark ? 'text-gray-200' : 'text-gray-700'
                }`}
              >
                批次新增球員（一行一位）：
              </label>
              <span className="text-[11px] text-gray-400">
                將接續加在現有名單後方
              </span>
            </div>
            <textarea
              ref={batchTextareaRef}
              rows="4"
              value={batchAddText}
              onChange={(e) => setBatchAddText(e.target.value)}
              placeholder={
                '請輸入要加入的球員名字，一行一人\n王小明\n李小美\n陳大華\n張志豪'
              }
              className={`w-full text-sm font-medium p-2.5 border rounded-lg focus:outline-none transition border-green-500 ${
                isDark ? 'bg-gray-800 text-white' : 'bg-white text-gray-800'
              }`}
            ></textarea>
            <div className="mt-2 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddBox(false);
                  setBatchAddText('');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                  isDark
                    ? 'text-gray-300 bg-gray-700 hover:bg-gray-600'
                    : 'text-gray-600 bg-gray-200 hover:bg-gray-300'
                }`}
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmBatchAdd}
                className="px-4 py-1.5 text-xs font-bold text-gray-900 bg-green-500 hover:bg-green-400 rounded-lg shadow-sm flex items-center space-x-1 transition"
              >
                <i className="fa-solid fa-check"></i>
                <span>確認新增</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <div
        className={`mt-4 pt-3 border-t flex justify-between items-center text-xs ${
          isDark ? 'border-gray-700' : 'border-gray-100'
        }`}
      >
        <span className="text-gray-400">{`在場球員: ${activePlayers.length} 人 / 總球員: ${players.length} 人`}</span>
      </div>
    </section>
  );
}
