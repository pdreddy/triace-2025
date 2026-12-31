import { useState, useEffect } from 'react';

function useMyPosts(service, uid) {
  const [posts, setPosts] = useState({});
  useEffect(() => {
    setPosts({});
    if (!uid || !service.subscribeMyPartnerPosts) return;
    return service.subscribeMyPartnerPosts(uid, setPosts);
  }, [service, uid]);
  return posts;
}

export { useMyPosts };
