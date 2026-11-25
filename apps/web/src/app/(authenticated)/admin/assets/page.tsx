'use client';

import React, { useState } from 'react';
import {
  CheckCircle,
  Plus,
  Search,
  Laptop,
  Key,
  Projector,
  FlaskConical,
  RotateCcw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { useAdminStore } from '@/lib/use-admin-store';
import { AssetIssuanceItem } from '@/lib/admin-data';

export default function AssetIssuancePage() {
  const { assets, issueAsset, updateAssetStatus } = useAdminStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [assetTag, setAssetTag] = useState('');
  const [assetType, setAssetType] = useState<AssetIssuanceItem['assetType']>('LAPTOP');
  const [makeModel, setMakeModel] = useState('');
  const [assignedStaffId, setAssignedStaffId] = useState('');
  const [assignedStaffName, setAssignedStaffName] = useState('');

  const filteredAssets = assets.filter((a) => {
    return (
      a.assetTag.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.makeModel.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.assignedStaffName.toLowerCase().includes(searchTerm.toLowerCase())
    );
  });

  const handleIssueAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetTag || !makeModel || !assignedStaffName) return;

    issueAsset({
      assetTag,
      assetType,
      makeModel,
      assignedStaffId: assignedStaffId || 'STF-TCH-XXXX',
      assignedStaffName,
      issuedDate: new Date().toISOString().split('T')[0] ?? '',
      condition: 'EXCELLENT',
      status: 'ISSUED',
    });

    setShowIssueModal(false);
    setAssetTag('');
    setMakeModel('');
    setAssignedStaffId('');
    setAssignedStaffName('');
    setNotice(`Asset ${assetTag}: this action is not connected to a live service. No issuance record was created.`);
  };

  const handleReturnAsset = (id: string) => {
    updateAssetStatus(id, 'RETURNED');
    setNotice(`Asset ${id}: this action is not connected to a live service. No return was recorded.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-stitch-gold-700 uppercase tracking-wider mb-1">
            <CheckCircle className="w-4 h-4" />
            <span>MOD-12 · Institutional Asset Custody & Equipment Issuance</span>
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 font-heading">
            Faculty Asset & Instructional Equipment Register
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Track hardware laptops, laboratory instrumentation, interactive projectors, and facility security keysets
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowIssueModal(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stitch-primary text-white text-xs font-bold hover:bg-stitch-primary-600 shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Issue New Asset</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Asset Inventory Table */}
      <Card className="bg-white border-stitch-border overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="relative w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search by asset tag, model, or staff..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-stitch-primary focus:outline-hidden"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3.5">Asset Tag</th>
                <th className="p-3.5">Type</th>
                <th className="p-3.5">Equipment / Model</th>
                <th className="p-3.5">Assigned Custodian</th>
                <th className="p-3.5">Issued Date</th>
                <th className="p-3.5">Condition</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAssets.map((ast) => (
                <tr key={ast.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-mono font-bold text-slate-800">{ast.assetTag}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                      {ast.assetType}
                    </span>
                  </td>
                  <td className="p-3.5 font-medium text-slate-800">{ast.makeModel}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-900">{ast.assignedStaffName}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{ast.assignedStaffId}</div>
                  </td>
                  <td className="p-3.5 font-mono text-slate-600">{ast.issuedDate}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700">
                      {ast.condition}
                    </span>
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        ast.status === 'ISSUED'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {ast.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right">
                    {ast.status === 'ISSUED' ? (
                      <button
                        type="button"
                        onClick={() => handleReturnAsset(ast.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 text-[11px] font-bold"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Return</span>
                      </button>
                    ) : (
                      <span className="text-slate-400 text-[11px]">Returned</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal: Issue Asset */}
      {showIssueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Issue Institutional Equipment</h3>
              <button
                type="button"
                onClick={() => setShowIssueModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleIssueAsset} className="space-y-3 mt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Asset Tag *</label>
                  <input
                    type="text"
                    required
                    value={assetTag}
                    onChange={(e) => setAssetTag(e.target.value)}
                    placeholder="e.g. AST-LTP-099"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Asset Type</label>
                  <select
                    value={assetType}
                    onChange={(e) => setAssetType(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  >
                    <option value="LAPTOP">Staff Laptop</option>
                    <option value="PROJECTOR">Classroom Projector</option>
                    <option value="LAB_EQUIPMENT">Lab Instrumentation</option>
                    <option value="SECURITY_KEYSET">Master Keyset</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Make & Model Description *</label>
                <input
                  type="text"
                  required
                  value={makeModel}
                  onChange={(e) => setMakeModel(e.target.value)}
                  placeholder="e.g. Lenovo ThinkPad T14s Gen 4"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Custodian Name *</label>
                  <input
                    type="text"
                    required
                    value={assignedStaffName}
                    onChange={(e) => setAssignedStaffName(e.target.value)}
                    placeholder="e.g. Bethlehem Assefa"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Staff ID</label>
                  <input
                    type="text"
                    value={assignedStaffId}
                    onChange={(e) => setAssignedStaffId(e.target.value)}
                    placeholder="STF-TCH-004"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowIssueModal(false)}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-stitch-primary text-white rounded-lg hover:bg-stitch-primary-600 font-bold shadow-xs"
                >
                  Issue Asset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
