import { Controls, Background, BackgroundVariant } from 'reactflow';

export const CanvasControls = () => {
    return (
        <>
            <Controls
                className="!bg-card !border-border"
                showInteractive={false}
            />
            <Background
                variant={BackgroundVariant.Dots}
                gap={20}
                size={1}
                color="hsl(var(--canvas-dot))"
                className="bg-canvas-bg"
            />
        </>
    );
};