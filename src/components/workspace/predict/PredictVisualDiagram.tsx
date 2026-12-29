"use client";

import type {
  PredictDiagramEdge,
  PredictDiagramNode,
  PredictDiagramState,
} from "@/types/iseva";

const NODE_W = 124;
const NODE_H = 58;

interface PredictVisualDiagramProps {
  nodes: PredictDiagramNode[];
  edges: PredictDiagramEdge[];
  state?: PredictDiagramState;
}

function getEdgeEndpoints(
  from: PredictDiagramNode,
  to: PredictDiagramNode
): { x1: number; y1: number; x2: number; y2: number; midX: number; midY: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const halfW = NODE_W / 2 + 2;
  const halfH = NODE_H / 2 + 2;

  const useHorizontal = Math.abs(dx) * halfH > Math.abs(dy) * halfW;
  const scale = useHorizontal
    ? halfW / Math.abs(dx || 1)
    : halfH / Math.abs(dy || 1);

  const x1 = from.x + dx * scale;
  const y1 = from.y + dy * scale;
  const x2 = to.x - dx * scale;
  const y2 = to.y - dy * scale;

  return {
    x1,
    y1,
    x2,
    y2,
    midX: (x1 + x2) / 2,
    midY: (y1 + y2) / 2,
  };
}

export function PredictVisualDiagram({
  nodes,
  edges,
  state,
}: PredictVisualDiagramProps) {
  const nodeMap = new Map<string, PredictDiagramNode>(
    nodes.map((n) => [n.id, n])
  );

  const activeNodes = new Set(state?.activeNodeIds ?? []);
  const successNodes = new Set(state?.successNodeIds ?? []);
  const dangerNodes = new Set(state?.dangerNodeIds ?? []);
  const hiddenNodes = new Set(state?.hiddenNodeIds ?? []);
  const activeEdges = new Set(state?.activeEdgeKeys ?? []);
  const dangerEdges = new Set(state?.dangerEdgeKeys ?? []);

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-hairline bg-canvas p-3 sm:p-4">
      {state?.badgeText && (
        <div className="mb-2 flex justify-end">
          <span className="rounded-md border border-hairline bg-surface px-2.5 py-0.5 font-mono text-[10px] font-medium text-ink">
            {state.badgeText}
          </span>
        </div>
      )}

      <svg
        viewBox="0 0 640 236"
        className="h-auto w-full select-none"
        role="img"
        aria-label="Interactive system flow diagram"
      >
        <defs>
          <marker
            id="iseva-arrow-muted"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="currentColor" className="text-muted/60" />
          </marker>
          <marker
            id="iseva-arrow-accent"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="currentColor" className="text-accent" />
          </marker>
          <marker
            id="iseva-arrow-danger"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="currentColor" className="text-[#EF4444]" />
          </marker>
        </defs>

        {/* Edges */}
        {edges.map((edge) => {
          const fromNode = nodeMap.get(edge.from);
          const toNode = nodeMap.get(edge.to);
          if (!fromNode || !toNode) return null;

          const edgeKey = `${edge.from}->${edge.to}`;
          const isHidden =
            hiddenNodes.has(edge.from) || hiddenNodes.has(edge.to);
          const isDanger = dangerEdges.has(edgeKey);
          const isActive = activeEdges.has(edgeKey);

          const { x1, y1, x2, y2, midX, midY } = getEdgeEndpoints(
            fromNode,
            toNode
          );
          const pathData = `M ${x1} ${y1} L ${x2} ${y2}`;

          const strokeClass = isDanger
            ? "text-[#EF4444]"
            : isActive
            ? "text-accent"
            : "text-muted/45";
          const marker = isDanger
            ? "url(#iseva-arrow-danger)"
            : isActive
            ? "url(#iseva-arrow-accent)"
            : "url(#iseva-arrow-muted)";

          return (
            <g
              key={edgeKey}
              style={{
                opacity: isHidden ? 0.16 : 1,
                transition: "opacity 280ms ease",
              }}
            >
              <path
                d={pathData}
                fill="none"
                stroke="currentColor"
                strokeWidth={isActive || isDanger ? 2.2 : 1.4}
                strokeDasharray={edge.dashed ? "5 4" : undefined}
                markerEnd={marker}
                className={strokeClass}
              />

              {(isActive || isDanger) && !isHidden && (
                <circle
                  r={3.8}
                  fill="currentColor"
                  className={isDanger ? "text-[#EF4444]" : "text-accent"}
                >
                  <animateMotion
                    dur={isDanger ? "1.35s" : "1.8s"}
                    repeatCount="indefinite"
                    path={pathData}
                  />
                </circle>
              )}

              {edge.label && (
                <g transform={`translate(${midX}, ${midY - 12})`}>
                  <rect
                    x={-26}
                    y={-9}
                    width={52}
                    height={16}
                    rx={5}
                    fill="currentColor"
                    className="text-canvas"
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={9.5}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    fill="currentColor"
                    className={
                      isDanger
                        ? "text-[#EF4444]"
                        : isActive
                        ? "text-accent"
                        : "text-muted"
                    }
                  >
                    {edge.label}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Nodes */}
        {nodes.map((node) => {
          const isHidden = hiddenNodes.has(node.id);
          const isDanger = dangerNodes.has(node.id);
          const isSuccess = successNodes.has(node.id);
          const isActive = activeNodes.has(node.id);

          const borderClass = isDanger
            ? "text-[#EF4444]"
            : isSuccess
            ? "text-[#10B981]"
            : isActive
            ? "text-accent"
            : "text-hairline";

          return (
            <g
              key={node.id}
              transform={`translate(${node.x - NODE_W / 2}, ${node.y - NODE_H / 2})`}
              style={{
                opacity: isHidden ? 0.2 : 1,
                transition: "opacity 280ms ease",
              }}
            >
              {/* Soft outer highlight glow for active/status nodes */}
              {(isActive || isSuccess || isDanger) && !isHidden && (
                <rect
                  x={-3}
                  y={-3}
                  width={NODE_W + 6}
                  height={NODE_H + 6}
                  rx={15}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  opacity={0.28}
                  className={borderClass}
                />
              )}

              {/* Node body */}
              <rect
                width={NODE_W}
                height={NODE_H}
                rx={12}
                fill="currentColor"
                className="text-surface"
              />
              {/* Node border */}
              <rect
                width={NODE_W}
                height={NODE_H}
                rx={12}
                fill="none"
                stroke="currentColor"
                strokeWidth={isActive || isSuccess || isDanger ? 2 : 1.2}
                className={borderClass}
              />

              {/* Primary label */}
              <text
                x={NODE_W / 2}
                y={node.sublabel ? 24 : NODE_H / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={12}
                fontWeight={600}
                fill="currentColor"
                className="text-ink"
              >
                {node.label}
              </text>

              {/* Secondary sublabel */}
              {node.sublabel && (
                <text
                  x={NODE_W / 2}
                  y={42}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={9.5}
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                  fill="currentColor"
                  className="text-muted"
                >
                  {node.sublabel}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}