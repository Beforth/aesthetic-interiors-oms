import { useEffect, useMemo, useState } from 'react';

/**
 * Pages a list that is already loaded in the browser: give it the rows, get back the rows of the current page and the
 * props for <Pagination />. Goes back to page 1 when the list changes length (a search or a filter), and never
 * stays on a page that no longer exists.
 *
 *   const { pageRows, pagination } = usePagedRows(rows);
 *   ...rows → pageRows ...   <Pagination {...pagination} />
 */
export function usePagedRows(rows, initialSize = 10) {
  const list = Array.isArray(rows) ? rows : [];
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialSize);
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));

  useEffect(() => {
    setPage(1);
  }, [list.length]);

  const current = Math.min(page, totalPages);
  const pageRows = useMemo(() => list.slice((current - 1) * pageSize, current * pageSize), [list, current, pageSize]);

  return {
    pageRows,
    page: current,
    pageSize,
    // spread onto <Pagination />; it hides itself when everything fits on one page
    pagination: {
      currentPage: current,
      totalPages,
      totalItems: list.length,
      pageSize,
      onPageChange: setPage,
      onPageSizeChange: (size) => {
        setPageSize(Number(size) || initialSize);
        setPage(1);
      },
    },
    // whether a footer is worth showing at all
    needed: list.length > Math.min(initialSize, pageSize),
  };
}

export default usePagedRows;
