import CompetitorBrandMaster from './CompetitorBrandMaster.jsx';
import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { Alert, Box, Typography } from '@mui/material';
import ProductMaster from './ProductMaster.jsx';
import ChildPartMaster from './ChildPartMaster.jsx';
import CustomerCategories from './CustomerCategories.jsx';
import DiscountMaster from './DiscountMaster.jsx';
import { request } from './api.js';
import VendorTypeMaster from './VendorTypeMaster.jsx';
import ServiceChargeMaster from './ServiceChargeMaster.jsx';
import './masters.css';

export default function Masters(){
  const [products,setProducts]=useState([]),[error,setError]=useState('');
  async function load(){const result=await request('/sales/products');setProducts(result.items);}
  useEffect(()=>{load().catch(e=>setError(e.message));},[]);
  const tabs=[['products','Products'],['child-parts','Child parts'],['service-charges','Service charges'],['amc-charges','AMC charges'],['product-categories','Product categories'],['customer-categories','Party categories'],['vendor-types','Vendor categories'],['competitor-brands','Competitor brands'],['discounts','Discounts']];
  return <Box className="masters-page">
    <header className="masters-page-heading">
      <Typography variant="overline" color="primary">ADMINISTRATION</Typography>
      <Typography variant="h4" fontWeight={700}>Masters</Typography>
    </header>
    <nav className="masters-nav" aria-label="Master sections">
      {tabs.map(([key,label])=><NavLink key={key} end to={'/admin/masters/'+key} className={({isActive})=>`masters-nav-link${isActive?' active':''}`}>{label}</NavLink>)}
    </nav>
    {error&&<Alert severity="error">{error}</Alert>}
    <Routes>
      <Route index element={<Navigate to="products" replace/>}/>
      <Route path="products" element={<ProductMaster products={products} request={request} admin onSaved={load}/>}/>
      <Route path="child-parts" element={<ChildPartMaster admin/>}/>
      <Route path="service-charges" element={<ServiceChargeMaster/>}/>
      <Route path="amc-charges" element={<ServiceChargeMaster amc/>}/>
      <Route path="product-categories" element={<CustomerCategories key="product" product/>}/>
      <Route path="customer-categories" element={<CustomerCategories key="customer"/>}/>
      <Route path="vendor-types" element={<VendorTypeMaster/>}/>
      <Route path="competitor-brands" element={<CompetitorBrandMaster/>}/>
      <Route path="discounts" element={<DiscountMaster/>}/>
      <Route path="*" element={<Navigate to="/admin/masters/products" replace/>}/>
    </Routes>
  </Box>;
}
