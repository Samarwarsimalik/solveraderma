import React from 'react';
import {Navigate,Route,Routes} from 'react-router-dom';
import {Activity,AdminLayout,AdminOrder,AdminOrders,ContentEditor,ContentList,LibraryPage,Overview,People,SettingsPage,Inquiries} from './admin';
import {AdminConsultations} from './consultation';
import TrafficAnalytics from './admin-analytics';
import {Empty} from './ui';
import {AdminAbout,AdminTestimonials,AdminReviews,AdminTestimonialDetail,AdminReviewDetail} from './reviews';
export default function AdminRoutes(){
  return <AdminLayout><Routes>
    <Route index element={<Overview/>}/><Route path="analytics" element={<TrafficAnalytics/>}/><Route path="about" element={<AdminAbout/>}/><Route path="testimonials" element={<AdminTestimonials/>}/><Route path="reviews" element={<AdminReviews/>}/><Route path="reviews/:id" element={<AdminReviewDetail/>}/><Route path="testimonials/:id" element={<AdminTestimonialDetail/>}/>
    <Route path="products" element={<ContentList/>}/><Route path="products/:id" element={<ContentEditor/>}/>
    <Route path="posts" element={<ContentList blog/>}/><Route path="posts/:id" element={<ContentEditor blog/>}/>
    <Route path="orders" element={<AdminOrders/>}/><Route path="orders/:id" element={<AdminOrder/>}/>
    <Route path="media" element={<LibraryPage/>}/><Route path="settings" element={<SettingsPage/>}/>
    {['categories','collections','skin-concerns','coupons','rewards','tax','delivery','banners','promotion','journal-banner','social','policies'].map(section=><Route key={section} path={section} element={<SettingsPage section={section}/>}/>)}
    <Route path="users" element={<People/>}/><Route path="inquiries" element={<Inquiries/>}/><Route path="consultations" element={<AdminConsultations/>}/><Route path="activity" element={<Activity/>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes></AdminLayout>;
}
