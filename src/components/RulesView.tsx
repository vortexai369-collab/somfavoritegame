import React from 'react';
import { ArrowRight } from 'lucide-react';
import { CURATED_PUZZLES } from '../engine/curatedPuzzles';
import type { ActiveTab } from '../types/game';
import { NemoBoard } from './NemoBoard';

interface RulesViewProps {
  onNavigate: (tab: ActiveTab) => void;
}

export function RulesView({ onNavigate }: RulesViewProps) {
  const tutorial = CURATED_PUZZLES[0]; // 3x2 target 10 -> 4 solutions

  return (
    <div className="space-y-10 max-w-5xl mx-auto">
      <div className="space-y-2 border-b border-slate-800 pb-6">
        <h1 className="text-3xl font-bold tracking-tight text-slate-100 [text-wrap:balance]">
          네모 세기 게임 규칙
        </h1>
        <p className="text-base text-slate-400 max-w-2xl leading-relaxed">
          격자 판 위에 그려진 직사각형 영역 가운데, 내부에 포함된 모든 숫자의 합이 타깃 넘버 조건을 만족하는 네모의 총 개수를 맞히는 논리 퍼즐입니다.
        </p>
      </div>

      {/* Visual Walkthrough with the PDF's Exact Tutorial Example */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
        <NemoBoard
          grid={tutorial.grid}
          target={tutorial.target}
          condition={tutorial.condition}
          overlays={tutorial.solutions.map((rect, idx) => ({ rect, colorIndex: idx }))}
          interactive={true}
          showDragSum={true}
        />

        <div className="space-y-5">
          <h2 className="text-xl font-bold text-slate-100">예제: 타깃 10 만들기 (정답 4개)</h2>
          <ol className="space-y-4 text-sm text-slate-300 leading-relaxed">
            <li>
              <strong className="text-slate-100">01. 빈 칸도 네모에 포함됩니다</strong>
              <p className="text-slate-400 mt-1">
                숫자가 적히지 않은 흰 칸은 값 0으로 취급합니다. 따라서 <span className="font-metric text-slate-200">[10]</span> 단독 1×1 네모 외에도, 옆의 빈 칸을 포함한 <span className="font-metric text-slate-200">2×1</span>과 아래 빈 칸을 포함한 <span className="font-metric text-slate-200">1×2</span> 모두 합이 10인 서로 다른 네모입니다.
              </p>
            </li>
            <li>
              <strong className="text-slate-100">02. 여러 숫자를 묶는 직사각형</strong>
              <p className="text-slate-400 mt-1">
                아래쪽 <span className="font-metric text-slate-200">2×2</span> 영역에는 4와 6, 그리고 두 개의 빈 칸이 들어 있어 합이 <span className="font-metric text-amber-400">4 + 6 = 10</span>이 됩니다. 이렇게 총 4개가 정답입니다.
              </p>
            </li>
            <li>
              <strong className="text-slate-100">03. 끊어진 공간(구멍)은 포함 불가</strong>
              <p className="text-slate-400 mt-1">
                고급 보드에는 칸 자체가 비어 있는 회색 배경(구멍)이 존재합니다. 직사각형 내부에 구멍이 단 한 칸이라도 포함되면 유효한 네모로 인정되지 않습니다.
              </p>
            </li>
            <li>
              <strong className="text-slate-100">04. 변형 조건: N 이상</strong>
              <p className="text-slate-400 mt-1">
                타깃 패널에 <span className="text-amber-300 font-medium">이상 (5+)</span>이 표기된 경우, 합이 타깃과 같거나 큰 모든 네모를 세어야 합니다. 간혹 정답이 <span className="font-metric text-slate-200">0개</span>인 함정 보드도 출제됩니다.
              </p>
            </li>
          </ol>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('practice')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap"
            >
              연습 모드로 익히기
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('quiz')}
              className="px-5 py-2.5 text-sm font-medium border border-slate-700 text-slate-200 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              바로 퀴즈 도전하기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
