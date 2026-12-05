-- Q119i (board S29b, docs/quizbuks/plans/Q119-sponsor-pages.md section 3.5): where a product shows is ticked on the
-- product, "the public page" one of the places beside the quizzes. A listed product with on_page false shows only with
-- the quizzes it is linked to; every product shown so far was on the page.
ALTER TABLE qb_sponsor_product ADD COLUMN on_page boolean NOT NULL DEFAULT true;
