import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coins,
  Play,
  Users,
} from "./icons.jsx";
import {
  CatalogState,
  Favorite,
  Media,
  purchases,
  typeName,
} from "./CourseParts.jsx";
import CourseSearch from "./CourseSearch.jsx";
import {recommendCourses} from "../../shared/course-recommendations.mjs";

export default function Home({
  catalog,
  retry,
  saved,
  toggle,
  onOpen,
  onLibrary,
  recent,
  onRecent,
  recoveryDrafts = [],
  recoveringDraft = '',
  onRestoreDraft,
  onDismissDraft,
  searchProps,
}) {
  const [selected, select] = useState(null);
  const course =
    catalog.courses.find((item) => item.id === selected) || catalog.courses[0];
  const recommended = recommendCourses(catalog.courses);
  const posters = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const row = posters.current;
    if (!row) return;
    function measure() {
      setEdges({ left: row.scrollLeft > 2, right: row.scrollWidth - row.scrollLeft - row.clientWidth > 2 });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    row.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => { observer.disconnect(); row.removeEventListener("scroll", measure); };
  }, [catalog.courses, catalog.loading, catalog.error]);
  function browse(direction) {
    const row = posters.current;
    row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  return (
    <section className="home-view" aria-label="首页">
      {course && <Media className="hero-image" src={course.bannerUrl || course.thumbnailUrl} priority />}
      <div className="hero-scrim" />
      <div className="home-inner">
        <CourseSearch catalog={catalog} onOpen={onOpen} {...searchProps} />
        {(recoveryDrafts.length > 0 || recent) && <section className="home-resume" aria-label="继续学习与恢复">
          {recoveryDrafts.slice(0,3).map(draft => <article className="recovery-card" key={draft.runId + '/' + draft.mode}>
            <div><small>未完成的{draft.mode === 'CANVAS' ? '画布' : 'VibeCoding'}作品</small><strong>{draft.title}</strong>
              <span>{new Date(draft.capturedAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}</span></div>
            <div>
              <button type="button" disabled={Boolean(recoveringDraft)} onClick={() => onRestoreDraft?.(draft)}>
                {recoveringDraft === draft.runId + '/' + draft.mode ? '正在恢复…' : '恢复草稿'}
              </button>
              <button type="button" className="quiet" onClick={() => onDismissDraft?.(draft)}>忽略</button>
            </div>
          </article>)}
          {recent && <button type="button" className="recent-course" onClick={onRecent}>
            <span className="recent-course-cover">{recent.thumbnailUrl ? <Media src={recent.thumbnailUrl} lazy /> : <Clock3 size={18} />}</span>
            <span><small>继续上次学习</small><strong>{recent.title}</strong></span>
            <ArrowRight size={16} />
          </button>}
        </section>}
        <CatalogState catalog={catalog} retry={retry}>
          {course && (
            <>
              <div className="hero-copy" key={course.id}>
                <div className="eyebrow">
                  <span>{typeName(course)}</span>
                </div>
                <h1>{course.title}</h1>
                <div className="hero-facts">
                  <span>
                    <Coins />
                    <b>{course.price}</b> 积分
                  </span>
                  <span>
                    <Users />
                    购买 {purchases(course)}
                  </span>
                </div>
                <div className="hero-meta">
                  <Clock3 size={14} />
                  {course.duration}
                  <i /> {course.level}
                </div>
                <p>
                  {course.subtitle}
                  {course.steps.length > 1 && (
                    <>
                      <br />
                      学习路径：{course.steps.slice(0, 3).join(" → ")}
                    </>
                  )}
                </p>
                <div className="hero-actions">
                  <button
                    className="hero-primary"
                    onClick={(e) => onOpen(course, e.currentTarget)}
                  >
                    <Play size={14} fill="currentColor" />
                    查看课程
                  </button>
                  <Favorite
                    course={course}
                    saved={saved.has(course.id)}
                    toggle={toggle}
                  />
                </div>
              </div>
              <section className="home-shelf" aria-label="推荐课程">
                <header>
                  <button className="shelf-all" aria-label="查看全部课程" title="查看全部课程" onClick={onLibrary}>
                    <ArrowRight size={18} />
                  </button>
                </header>
                <div className="poster-row" ref={posters}>
                  {recommended.map((item) => (
                    <button
                      key={item.id}
                      aria-pressed={item.id === course.id}
                      className="poster"
                      onClick={() => select(item.id)}
                    >
                      <span className="poster-frame">
                        <Media src={item.thumbnailUrl} position={item.coverPosition} lazy />
                      </span>
                      <span className="poster-copy">
                        <strong>{item.title}</strong>
                        <small>{item.category}</small>
                      </span>
                    </button>
                  ))}
                </div>
                {edges.left && <button className="shelf-next shelf-prev" aria-label="向前滚动推荐课程" onClick={() => browse(-1)}><ChevronLeft /></button>}
                {edges.right && (
                  <button
                    className="shelf-next"
                    aria-label="滚动推荐课程"
                    onClick={() => browse(1)}
                  >
                    <ChevronRight />
                  </button>
                )}
              </section>
            </>
          )}
        </CatalogState>
      </div>
    </section>
  );
}
