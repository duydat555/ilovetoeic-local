import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { studioService, type StudioProject } from '../../services/studio';
import { ListeningEditor } from '../../components/studio/ListeningEditor';
import { QuestionsEditor } from '../../components/studio/QuestionsEditor';
import { BoneyardSkeleton } from '../../components/common/BoneyardSkeleton';

export const StudioEditorPage: React.FC = () => {
  const { projectId = '' } = useParams();
  const [project, setProject] = useState<StudioProject | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setProject(null);
    studioService.get(projectId).then((p) => { if (alive) setProject(p); }).catch((err) => { if (alive) setError(err instanceof Error ? err.message : 'Không mở được dự án.'); });
    return () => { alive = false; };
  }, [projectId]);

  return (
    <div className="mx-auto w-full max-w-6xl pb-24 text-content">
      {error && (
        <div role="alert" className="space-y-3">
          <p className="text-sm text-rose-600">{error}</p>
          <Link to="/admin/studio" className="text-sm font-bold underline">Về danh sách</Link>
        </div>
      )}
      {!project && !error && <BoneyardSkeleton variant="card" count={2} />}
      {project?.status === 'processing' && (
        <div className="space-y-2">
          <p className="text-sm">AI vẫn đang xử lý dự án này ({project.progress}%). Hãy quay lại danh sách và mở lại sau ít phút.</p>
          <Link to="/admin/studio" className="text-sm font-bold underline">Về danh sách</Link>
        </div>
      )}
      {project?.status === 'failed' && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-rose-600">Dự án gặp lỗi: {project.error}</p>
          <Link to="/admin/studio" className="text-sm font-bold underline">Về danh sách</Link>
        </div>
      )}
      {project && (project.status === 'ready' || project.status === 'published') && (
        project.kind === 'listening'
          ? <ListeningEditor key={project.id} project={project} onProjectChange={setProject} />
          : <QuestionsEditor key={project.id} project={project} onProjectChange={setProject} />
      )}
    </div>
  );
};

export default StudioEditorPage;
