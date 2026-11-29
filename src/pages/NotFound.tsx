import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Compass, LifeBuoy } from "lucide-react";
import { EASE } from "../components/Motion";

export default function NotFoundPage() {
  const reduced = useReducedMotion();
  return (
    <div className="nf">
      <div className="nf-inner">
        <motion.div className="nf-code" initial={reduced ? false : { opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: EASE }}>
          404
          <span className="glow" aria-hidden>404</span>
        </motion.div>
        <svg className="nf-chart" viewBox="0 0 420 90" preserveAspectRatio="none" aria-hidden>
          <motion.polyline
            points="0,70 40,58 80,64 120,44 160,52 200,30 240,38 280,20 320,28 360,10 420,16"
            fill="none"
            stroke="#b7e66b"
            strokeWidth="2"
            strokeLinejoin="round"
            initial={reduced ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 0.85 }}
            transition={{ duration: 1.4, ease: EASE }}
          />
          <polyline points="0,70 40,58 80,64 120,44 160,52 200,30 240,38 280,20 320,28 360,10 420,16 420,90 0,90" fill="#b7e66b12" stroke="none" />
        </svg>
        <h1>This page slipped outside the spread</h1>
        <p>
          The route you requested doesn't exist — it may have been moved, or the link is stale. The market feed, terminal and
          portal are all still running.
        </p>
        <div className="nf-actions">
          <Link to="/"><button className="primary-btn"><ArrowLeft size={14} /> Back to home</button></Link>
          <Link to="/markets"><button className="outline-btn"><Compass size={14} /> Browse markets</button></Link>
          <Link to="/contact"><button className="subtle-btn"><LifeBuoy size={14} /> Contact support</button></Link>
        </div>
      </div>
    </div>
  );
}
