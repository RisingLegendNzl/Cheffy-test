// web/src/components/DiagnosticLogViewer.jsx
// The log bar along the bottom. Drag its top edge, or use the arrow, to open it.
import React, { useEffect, useRef, useCallback } from 'react';
import { ChevronDown, ChevronUp, Download } from 'lucide-react';

// --- Local Dependencies ---
import LogEntry from './LogEntry';

const DiagnosticLogViewer = ({ logs, height, setHeight, isOpen, setIsOpen, onDownloadLogs }) => {
    const logContainerRef = useRef(null);
    const resizeHandleRef = useRef(null);
    const minHeight = 50;

    useEffect(() => {
        if (isOpen && logContainerRef.current) {
            logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
        }
    }, [logs, isOpen]);

    const startResizing = useCallback((mouseDownEvent) => {
        mouseDownEvent.preventDefault();
        const startY = mouseDownEvent.clientY;
        const startHeight = height;
        const doDrag = (mouseMoveEvent) => {
            const newHeight = startHeight - (mouseMoveEvent.clientY - startY);
            if (newHeight > minHeight && newHeight < window.innerHeight * 0.9) {
                setHeight(newHeight);
                setIsOpen(true);
            } else if (newHeight <= minHeight) {
                setHeight(minHeight);
                setIsOpen(false);
            }
        };
        const stopDrag = () => {
            document.removeEventListener('mousemove', doDrag);
            document.removeEventListener('mouseup', stopDrag);
        };
        document.addEventListener('mousemove', doDrag);
        document.addEventListener('mouseup', stopDrag);
    }, [height, setHeight, setIsOpen, minHeight]); // ✅ FIXED: Added all dependencies

    const toggleOpen = () => {
        if (isOpen) {
            setIsOpen(false);
        } else {
            setIsOpen(true);
            if (height <= minHeight) {
                setHeight(250); // Restore to a reasonable height if it was minimized
            }
        }
    };

    const currentDisplayHeight = isOpen ? height : minHeight;

    return (
        <section aria-label="Orchestrator logs" style={{ height: `${currentDisplayHeight}px` }} className="ps-logs">
            <div ref={resizeHandleRef} onMouseDown={startResizing} className="ps-logs-grip" />
            <div className="ps-logs-bar">
                <h2>Orchestrator logs</h2>
                {logs && logs.length > 0 && (
                    <button type="button" className="ps-logs-btn" onClick={onDownloadLogs} title="Download logs"><Download size={16} /> Download</button>
                )}
                <button type="button" className="ps-logs-btn is-icon" onClick={toggleOpen} aria-expanded={isOpen} aria-label={isOpen ? 'Close logs' : 'Open logs'}>
                    {isOpen ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
                </button>
            </div>
            {isOpen && (
                <div ref={logContainerRef} className="flex-grow overflow-y-auto p-2 bg-gray-900 text-white font-mono text-xs">
                    {logs.length > 0 ? logs.map((log, index) => <LogEntry key={index} log={log} />) : <span className="text-gray-500 p-2">Awaiting plan generation...</span>}
                </div>
            )}
        </section>
    );
};

export default DiagnosticLogViewer;
