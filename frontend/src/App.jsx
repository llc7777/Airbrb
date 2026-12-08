import { Navigate, Outlet, Routes, Route } from "react-router-dom";
import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";
import HostedListings from "./pages/HostedListings";
import CreateListing from "./pages/CreateListing";
import EditListing from "./pages/EditListing";
import ViewListing from "./pages/ViewListing";
import ManageBookings from "./pages/ManageBookings";
import { useAuth } from "./hooks/useAuth";

const RequireAuthentication = () => {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Outlet /> : <Navigate to="/login" replace />;
};

const App = () => {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/listings/:listingId" element={<ViewListing />} />
      <Route element={<RequireAuthentication />}>
        <Route path="/hosted-listings" element={<HostedListings />} />
        <Route path="/listings/new" element={<CreateListing />} />
        <Route path="/listings/:listingId/edit" element={<EditListing />} />
        <Route path="/listings/:listingId/bookings" element={<ManageBookings />} />
      </Route>
    </Routes>
  );
};

export default App;
