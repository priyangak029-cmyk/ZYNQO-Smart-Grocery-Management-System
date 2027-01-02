import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  Clock,
  Menu,
  Play,
  Receipt,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingUp,
  WifiOff,
  X,
  Boxes,
  CalendarClock,
  Globe,
} from 'lucide-react';
import { ZynqoLogo } from './ZynqoBrand';
import { LandingInteractivePreview } from './LandingInteractivePreview';
import { LandingTrustSections } from './LandingTrustSections';
import { api } from '../lib/api';
import type { Language } from '../types';

interface LandingPageProps {
  onLoginClick: () => void;
  onGetStartedClick: (planTier?: string) => void;
  language: Language;
  onLanguageChange: (lang: Language) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onLoginClick,
  onGetStartedClick,
  language,
  onLanguageChange,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoTab, setDemoTab] = useState<'billing' | 'expiry' | 'offline'>('billing');

  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactStore, setContactStore] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactStatus, setContactStatus] = useState<'idle' | 'submitting' | 'sent' | 'error'>('idle');
  const [contactFeedback, setContactFeedback] = useState('');

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactStatus('submitting');
    setContactFeedback('');
    try {
      const res = await api.submitContact({
        name: contactName,
        email: contactEmail,
        storeName: contactStore,
        message: contactMessage,
      });
      setContactStatus('sent');
      setContactFeedback(res.message);
      setContactName('');
      setContactEmail('');
      setContactStore('');
      setContactMessage('');
    } catch (err) {
      setContactStatus('error');
      setContactFeedback(err instanceof Error ? err.message : 'Unable to send message.');
    }
  };

  return (
    <div id="home" className="min-h-screen bg-[#F6F8F7] text-slate-900">
      {/* Header: 3-zone top bar contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a href="#home" className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-lg">
            <ZynqoLogo variant="light" size="md" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#preview" className="hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0">
              Preview
            </a>
            <a href="#features" className="hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#pricing" className="hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#faq" className="hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
            <a href="#contact" className="hover:text-emerald-800 transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onLanguageChange(language === 'en' ? 'ta' : 'en')}
              className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              title="Switch Language"
            >
              <Globe className="w-3.5 h-3.5" />
              {language === 'en' ? 'தமிழ்' : 'English'}
            </button>
            <button
              type="button"
              onClick={onLoginClick}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-emerald-900 hover:bg-emerald-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => onGetStartedClick('growth')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#064E3B] hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Get Started
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
            {['Preview', 'Features', 'Pricing', 'FAQ', 'Contact'].map((item) => (
              <a
                key={item}
                href={`#${item.toLowerCase()}`}
                onClick={() => setMobileMenuOpen(false)}
                className="block px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 rounded-lg"
              >
                {item}
              </a>
            ))}
            <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLoginClick();
                }}
                className="flex-1 py-2.5 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onGetStartedClick('growth');
                }}
                className="flex-1 py-2.5 text-sm font-semibold text-white bg-[#064E3B] rounded-lg"
              >
                Get Started
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-white border-b border-slate-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-semibold tracking-wide text-emerald-700 mb-3">
                ZYNQO · Manage · Track · Grow
              </p>
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight text-slate-900 leading-[1.08] text-balance">
                ZYNQO
                <span className="block text-2xl sm:text-3xl lg:text-4xl font-bold text-[#064E3B] mt-2">
                  Smart Grocery Management System
                </span>
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Manage your store, track inventory, monitor sales and grow your business — all in one place.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => onGetStartedClick('growth')}
                  className="min-h-[48px] px-6 py-3 bg-[#064E3B] hover:bg-emerald-800 text-white font-semibold text-sm rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  Get Started
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#preview"
                  className="min-h-[48px] px-6 py-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-semibold text-sm rounded-xl border border-emerald-200 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-emerald-800 text-emerald-800" />
                  Try Live Preview
                </a>
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(true)}
                  className="min-h-[48px] px-4 py-3 text-slate-600 hover:text-emerald-900 font-semibold text-sm rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  Quick Tour
                </button>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-100 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500">
                <span>Offline POS Billing</span>
                <span aria-hidden="true">·</span>
                <span>Expiry Date Tracking</span>
                <span aria-hidden="true">·</span>
                <span>Owner &amp; Employee Roles</span>
                <span aria-hidden="true">·</span>
                <span>English &amp; தமிழ்</span>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full rounded-2xl overflow-hidden border border-emerald-200/80 bg-emerald-50 flex items-center justify-center min-h-[280px]">
                <img
                  src="/src/assets/images/hero_grocery_storefront_1796136690611.jpg"
                  alt="Green and white modern neighborhood grocery storefront powered by ZYNQO"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-emerald-950/35 via-transparent to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 bg-white/95 backdrop-blur-sm border border-emerald-100 rounded-xl p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      Built for modern kirana &amp; supermarket counters
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      Fast billing, live stock sync, and automated expiry protection
                    </p>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0">
                    POS Ready
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Operational Capabilities Strip */}
      <section className="bg-[#064E3B] text-white border-b border-emerald-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="font-display text-2xl font-bold tabular-nums">100% Offline</p>
            <p className="text-xs text-emerald-100/80 mt-1">IndexedDB POS &amp; auto-sync</p>
          </div>
          <div>
            <p className="font-display text-2xl font-bold tabular-nums">2 Roles</p>
            <p className="text-xs text-emerald-100/80 mt-1">Owner &amp; Employee permissions</p>
          </div>
          <div>
            <p className="font-display text-2xl font-bold tabular-nums">Zero Waste</p>
            <p className="text-xs text-emerald-100/80 mt-1">Configurable expiry alerts</p>
          </div>
          <div>
            <p className="font-display text-2xl font-bold tabular-nums">EN / தமிழ்</p>
            <p className="text-xs text-emerald-100/80 mt-1">Full bilingual store workflow</p>
          </div>
        </div>
      </section>

      {/* Interactive Live Product Preview (POS, Smart Stock Forecast, Expiry Alerts) */}
      <LandingInteractivePreview />

      {/* Features Section — Asymmetric Bento Layout */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold text-emerald-700">01. Platform Capabilities</p>
          <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
            Everything a grocery store needs from counter to stockroom
          </h2>
          <p className="mt-3 text-slate-600 text-base">
            Replace paper ledgers and disconnected billing tools with one reliable, installable store platform.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Smart Billing (featured wide card) */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-7 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-4">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 shrink-0">
                <Receipt className="w-5 h-5" />
              </div>
              <span className="text-xs font-medium text-slate-500">01 · Counter POS</span>
            </div>
            <div className="mt-6">
              <h3 className="font-display text-xl font-bold text-slate-900">Smart Billing</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-xl">
                Create multi-item customer bills in seconds with instant product search, automatic subtotal and discount calculations, unique bill numbers, printable receipts, and automatic stock deduction.
              </p>
            </div>
            <div className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-3 gap-4 text-xs">
              <div>
                <p className="font-semibold text-slate-900">Unique Bill IDs</p>
                <p className="text-slate-500 mt-0.5">No duplicate receipts</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Cash, UPI &amp; Card</p>
                <p className="text-slate-500 mt-0.5">Tracked per transaction</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">Print Ready</p>
                <p className="text-slate-500 mt-0.5">80mm &amp; A4 layouts</p>
              </div>
            </div>
          </div>

          {/* Offline Functionality */}
          <div className="bg-[#064E3B] text-white rounded-2xl p-7 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-4">
              <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center text-emerald-300 shrink-0">
                <WifiOff className="w-5 h-5" />
              </div>
              <span className="text-xs font-medium text-emerald-200">02 · Resilience</span>
            </div>
            <div className="mt-6">
              <h3 className="font-display text-xl font-bold">Offline Functionality</h3>
              <p className="mt-2 text-sm text-emerald-100/90 leading-relaxed">
                Keep billing and checking stock even when the internet drops. Changes persist in IndexedDB and synchronize safely without duplicate bills once connectivity returns.
              </p>
            </div>
          </div>

          {/* Inventory Management */}
          <div className="bg-white rounded-2xl border border-slate-200 p-7">
            <div className="flex items-start justify-between gap-4">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 shrink-0">
                <Boxes className="w-5 h-5" />
              </div>
              <span className="text-xs font-medium text-slate-500">03 · Stockroom</span>
            </div>
            <h3 className="mt-5 font-display text-lg font-bold text-slate-900">Inventory Management</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Track Product ID, category, purchase &amp; selling prices, supplier, and available units with instant low-stock alerts and full adjustment logs.
            </p>
          </div>

          {/* Expiry Date Alerts */}
          <div className="bg-white rounded-2xl border border-slate-200 p-7">
            <div className="flex items-start justify-between gap-4">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 shrink-0">
                <CalendarClock className="w-5 h-5" />
              </div>
              <span className="text-xs font-medium text-slate-500">04 · Shelf Life</span>
            </div>
            <h3 className="mt-5 font-display text-lg font-bold text-slate-900">Expiry Date Alerts</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Highlight expired stock immediately, monitor upcoming expiry dates within your custom reminder window, and let staff renew batch dates cleanly.
            </p>
          </div>

          {/* Sales Reports */}
          <div className="bg-white rounded-2xl border border-slate-200 p-7">
            <div className="flex items-start justify-between gap-4">
              <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 shrink-0">
                <BarChart3 className="w-5 h-5" />
              </div>
              <span className="text-xs font-medium text-slate-500">05 · Analytics</span>
            </div>
            <h3 className="mt-5 font-display text-lg font-bold text-slate-900">Reports &amp; AI Stock Forecast</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Owner-only profit reports plus a Smart Stock Forecast that tracks daily billing velocity, predicts stockouts, and suggests reorder quantities with optional AI guidance.
            </p>
          </div>

          {/* Owner & Employee Access */}
          <div className="lg:col-span-3 bg-emerald-50/70 rounded-2xl border border-emerald-200/80 p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-[#064E3B] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">Owner &amp; Employee Access</h3>
                <p className="mt-1 text-sm text-slate-600 max-w-2xl">
                  Separate authenticated logins and server-enforced permissions. Store Owners manage team billing access and view profit reports, while Employees focus on expiry dates, stock updates, and permitted POS billing—never confidential profits.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onGetStartedClick('growth')}
              className="px-5 py-2.5 bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              Set Up Roles
            </button>
          </div>
        </div>
      </section>

      {/* Why Choose ZYNQO Section */}
      <section className="bg-white border-y border-slate-200/80 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5">
              <p className="text-sm font-semibold text-emerald-700">02. Why Choose ZYNQO</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900 text-balance">
                Practical retail discipline built for busy shop floors
              </h2>
              <p className="mt-4 text-slate-600 text-sm leading-relaxed">
                Grocery margins depend on fast checkout queues, accurate stock counts, and catching perishable items before they expire.
              </p>
              <button
                type="button"
                onClick={onLoginClick}
                className="mt-6 px-5 py-2.5 border border-slate-300 hover:border-emerald-700 text-slate-800 hover:text-emerald-900 text-sm font-semibold rounded-xl transition-colors"
              >
                Sign In to Your Store
              </button>
            </div>

            <div className="lg:col-span-7 divide-y divide-slate-200 border-t border-b border-slate-200">
              {[
                {
                  icon: Sparkles,
                  title: 'Easy to use',
                  desc: 'Clean touch-friendly buttons and bilingual English & Tamil screens that staff learn in minutes.',
                },
                {
                  icon: Clock,
                  title: 'Saves time',
                  desc: 'Instant product lookup and one-tap quantity controls cut checkout time and end-of-day tallying.',
                },
                {
                  icon: CalendarClock,
                  title: 'Reduces product wastage',
                  desc: 'Automated near-expiry reminders prompt staff to discount or rotate stock before items spoil.',
                },
                {
                  icon: Boxes,
                  title: 'Better inventory control',
                  desc: 'Every completed bill deducts stock automatically, keeping digital shelves aligned with physical aisles.',
                },
                {
                  icon: TrendingUp,
                  title: 'Helps grow businesses',
                  desc: 'Clear profit margin analytics show which products and categories drive real store earnings.',
                },
              ].map((item) => (
                <div key={item.title} className="py-5 flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                    <item.icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">{item.title}</h3>
                    <p className="mt-1 text-sm text-slate-600">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Store Scenarios, Hardware Compatibility, Offline Sync & FAQ */}
      <LandingTrustSections />

      {/* Pricing Section */}
      <section id="pricing" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold text-emerald-700">03. Transparent Pricing</p>
          <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
            Plans sized for single shops and growing supermarkets
          </h2>
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {[
            {
              id: 'starter',
              name: 'Starter Kirana',
              audience: 'For neighborhood single-counter stores',
              price: '₹0',
              cadence: '/ 30-day free trial',
              featured: false,
              limits: [
                'Up to 250 active SKUs',
                '1 Owner + 1 Employee account',
                'Offline POS billing & IndexedDB sync',
                'Expiry alerts & low-stock notifications',
              ],
            },
            {
              id: 'growth',
              name: 'Growth Mart',
              audience: 'For busy daily supermarkets & marts',
              price: '₹799',
              cadence: '/ month',
              featured: true,
              limits: [
                'Unlimited products & suppliers',
                '1 Owner + up to 8 Employees',
                'Full Owner Profit & Sales Reports + CSV',
                'English & Tamil bilingual POS workspace',
              ],
            },
            {
              id: 'pro',
              name: 'Multi-Counter Pro',
              audience: 'For high-volume retail teams',
              price: '₹1,699',
              cadence: '/ month',
              featured: false,
              limits: [
                'Unlimited SKUs & billing counters',
                'Unlimited Employee role controls',
                'Priority offline batch sync audit logs',
                'Dedicated onboarding & store setup',
              ],
            },
          ].map((plan) => (
            <div
              key={plan.id}
              className={`rounded-2xl p-7 flex flex-col justify-between ${
                plan.featured
                  ? 'bg-[#064E3B] text-white border border-emerald-900'
                  : 'bg-white text-slate-900 border border-slate-200'
              }`}
            >
              <div>
                <p className={`text-xs font-semibold ${plan.featured ? 'text-emerald-300' : 'text-emerald-700'}`}>
                  {plan.audience}
                </p>
                <h3 className="mt-2 font-display text-2xl font-bold">{plan.name}</h3>
                <div className="mt-5 flex items-baseline gap-1.5">
                  <span className="font-display text-4xl font-extrabold tabular-nums">{plan.price}</span>
                  <span className={`text-sm ${plan.featured ? 'text-emerald-100/80' : 'text-slate-500'}`}>
                    {plan.cadence}
                  </span>
                </div>

                <ul className="mt-6 space-y-3 text-sm">
                  {plan.limits.map((line) => (
                    <li key={line} className="flex items-start gap-2.5">
                      <Check
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          plan.featured ? 'text-emerald-300' : 'text-emerald-700'
                        }`}
                      />
                      <span className={plan.featured ? 'text-emerald-50' : 'text-slate-600'}>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => onGetStartedClick(plan.id)}
                className={`mt-8 w-full min-h-[44px] py-2.5 px-4 rounded-xl text-sm font-semibold transition-colors ${
                  plan.featured
                    ? 'bg-white text-[#064E3B] hover:bg-emerald-50'
                    : 'bg-[#064E3B] text-white hover:bg-emerald-800'
                }`}
              >
                Choose {plan.name}
              </button>
            </div>
          ))}
        </div>

        {/* Clear Free-Trial & Data Migration Terms */}
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-600">
          <div>
            <p className="font-semibold text-slate-900 text-sm">Free trial terms</p>
            <p className="mt-1.5 leading-relaxed">
              Starter includes a 30-day free trial with no card required. Your products, expiry dates, and bills remain intact when upgrading to Growth or Pro.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 text-sm">After the trial ends</p>
            <p className="mt-1.5 leading-relaxed">
              Nothing is deleted automatically. You can export your sales and forecast data as CSV anytime or upgrade to continue adding new SKUs and staff accounts.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 text-sm">Moving from paper or another POS</p>
            <p className="mt-1.5 leading-relaxed">
              Start instantly with ZYNQO’s sample starter catalog, add items manually, or send us your existing item sheet via the contact form for assisted onboarding.
            </p>
          </div>
        </div>
      </section>

      {/* About Us Section */}
      <section id="about" className="bg-white border-y border-slate-200/80 py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex">
            <div className="w-full rounded-2xl overflow-hidden border border-slate-200 bg-emerald-50 min-h-[260px]">
              <img
                src="/src/assets/images/about_grocery_aisle_1796136690576.jpg"
                alt="Inside a well-organized smart grocery store using ZYNQO"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-semibold text-emerald-700">04. About ZYNQO</p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
              Built to modernize everyday grocery commerce
            </h2>
            <p className="mt-4 text-slate-600 text-base leading-relaxed">
              ZYNQO was engineered specifically for independent grocers, organic food marts, and multi-staff supermarkets that need enterprise-grade inventory and expiry precision without bloated POS hardware.
            </p>
            <p className="mt-3 text-slate-600 text-base leading-relaxed">
              With offline-first IndexedDB storage, strict Owner vs. Employee boundaries, and native English and Tamil support, ZYNQO keeps every counter running smoothly—whether your fiber line is fast or completely down.
            </p>
            <div className="mt-6 pt-6 border-t border-slate-100 grid grid-cols-2 gap-6">
              <div>
                <p className="font-display text-lg font-bold text-slate-900">Manage • Track • Grow</p>
                <p className="text-xs text-slate-500 mt-1">Core store operating philosophy</p>
              </div>
              <div>
                <p className="font-display text-lg font-bold text-slate-900">Installable PWA</p>
                <p className="text-xs text-slate-500 mt-1">Runs on mobile, tablet &amp; desktop</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Contact Us Section */}
      <section id="contact" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5">
            <p className="text-sm font-semibold text-emerald-700">05. Contact Us</p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
              Questions about deploying ZYNQO in your store?
            </h2>
            <p className="mt-4 text-slate-600 text-sm leading-relaxed">
              Reach out for bulk catalog onboarding, custom thermal printer setup, or multi-branch assistance.
            </p>
            <div className="mt-8 space-y-4 text-sm text-slate-700">
              <div className="flex items-start gap-3">
                <Store className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">ZYNQO Retail Systems · Chennai &amp; Bengaluru</p>
                  <p className="text-xs text-slate-500 mt-0.5">Guided setup, staff walkthrough, and paper-to-digital onboarding requests</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">support@zynqo.store · +91 44 4812 9000</p>
                  <p className="text-xs text-slate-500 mt-0.5">English &amp; தமிழ் support · Mon–Sat, 9:30 AM – 7:00 PM IST · Typical reply within 1 business day</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Clock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">Training &amp; migration included on Growth/Pro</p>
                  <p className="text-xs text-slate-500 mt-0.5">1-on-1 counter setup check for printers, barcode scanners, and employee permissions</p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8">
            <form onSubmit={handleContactSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Your Name</label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Karthik Subramanian"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="owner@freshmart.in"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Store Name (Optional)</label>
                <input
                  type="text"
                  value={contactStore}
                  onChange={(e) => setContactStore(e.target.value)}
                  placeholder="GreenBasket Supermarket"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Message</label>
                <textarea
                  required
                  rows={4}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Tell us about your store size and billing counter requirements..."
                  className="w-full p-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>

              {contactFeedback && (
                <div
                  className={`p-3 rounded-xl text-sm font-medium ${
                    contactStatus === 'sent'
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                      : 'bg-red-50 text-red-800 border border-red-200'
                  }`}
                >
                  {contactFeedback}
                </div>
              )}

              <button
                type="submit"
                disabled={contactStatus === 'submitting'}
                className="min-h-[44px] px-6 py-2.5 bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-60"
              >
                {contactStatus === 'submitting' ? 'Sending...' : 'Send Message'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#064E3B] text-white border-t border-emerald-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div>
            <ZynqoLogo variant="dark" size="md" />
            <p className="mt-2 text-xs text-emerald-100/80">
              Smart Grocery Management System · Manage • Track • Grow
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-sm text-emerald-100/90">
            <a href="#preview" className="hover:text-white">Preview</a>
            <a href="#features" className="hover:text-white">Features</a>
            <a href="#pricing" className="hover:text-white">Pricing</a>
            <a href="#faq" className="hover:text-white">FAQ</a>
            <a href="#contact" className="hover:text-white">Contact</a>
            <button type="button" onClick={onLoginClick} className="hover:text-white font-semibold">
              Login
            </button>
          </div>
          <p className="text-xs text-emerald-200/70">
            © {new Date().getFullYear()} ZYNQO Systems. All rights reserved.
          </p>
        </div>
      </footer>

      {/* Watch Demo Modal */}
      {demoModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">ZYNQO Interactive Product Tour</h3>
                <p className="text-xs text-slate-500">Explore core workflows before launching your store</p>
              </div>
              <button
                type="button"
                onClick={() => setDemoModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6">
              <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'billing', label: 'Smart Billing POS' },
                    { id: 'expiry', label: 'Expiry Protection' },
                    { id: 'offline', label: 'Offline Sync' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDemoTab(t.id)}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                      demoTab === t.id ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-5">
                {demoTab === 'billing' && (
                  <div className="space-y-3">
                    <p className="text-sm font-bold text-emerald-950">Instant Counter Checkout</p>
                    <p className="text-sm text-slate-700">
                      Search items by name or Product ID, tap to add quantities, apply optional discounts, choose Cash/UPI/Card, and print a clean receipt. Stock deducts automatically in real time.
                    </p>
                    <div className="bg-white rounded-lg border border-emerald-200 p-3 font-mono-tabular text-xs flex justify-between">
                      <span>ZYN-1003 · Ponni Boiled Rice 5kg × 2</span>
                      <span className="font-bold text-emerald-900">₹690.00</span>
                    </div>
                  </div>
                )}
                {demoTab === 'expiry' && (
                  <div className="space-y-3">
                    <p className="text-sm font-bold text-emerald-950">Proactive Shelf-Life Tracking</p>
                    <p className="text-sm text-slate-700">
                      Employees get a dedicated Expiry Management screen showing Expired items in red, Expiring Soon items within your custom lead-time window, and one-tap batch date renewal or write-off.
                    </p>
                    <div className="bg-white rounded-lg border border-amber-200 p-3 text-xs flex justify-between items-center">
                      <span className="font-semibold text-slate-800">Aavin Full Cream Milk 500ml (42 packs)</span>
                      <span className="font-semibold text-amber-700">Expiring in 2 days</span>
                    </div>
                  </div>
                )}
                {demoTab === 'offline' && (
                  <div className="space-y-3">
                    <p className="text-sm font-bold text-emerald-950">True IndexedDB Offline Persistence</p>
                    <p className="text-sm text-slate-700">
                      When Wi-Fi drops, ZYNQO switches seamlessly to cached IndexedDB inventory, generates offline bills with deterministic idempotency IDs, and syncs once back online with zero duplicate bills.
                    </p>
                    <div className="bg-white rounded-lg border border-emerald-200 p-3 text-xs flex justify-between items-center">
                      <span className="font-semibold text-slate-800">Offline Queue · 100% Deduplicated</span>
                      <span className="font-semibold text-emerald-700">Ready Offline &amp; Online</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDemoModalOpen(false);
                    onGetStartedClick('growth');
                  }}
                  className="px-5 py-2.5 bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl"
                >
                  Launch Store Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
