// The Azure DevOps host services StrideAI asks the page for, as the host defines them (Microsoft's
// azure-devops-extension-api, Common/CommonServices, MIT). Only these ids and method shapes are used, so they are kept
// here instead of depending on that package: none of its code ever reached the bundle, and it does not accept
// azure-devops-extension-sdk 5 as a peer yet.

/** Contribution ids of the host services, passed to SDK.getService. */
export const CommonServiceIds = {
  /** Per-extension settings and documents stored by Azure DevOps. */
  ExtensionDataService: "ms.vss-features.extension-data-service",
  /** Navigation, page route, and hash of the host page. */
  HostNavigationService: "ms.vss-features.host-navigation-service",
  /** Panels and dialogs opened over the host page. */
  HostPageLayoutService: "ms.vss-features.host-page-layout-service",
  /** URLs of this organization's or collection's services. */
  LocationService: "ms.vss-features.location-service",
  /** The project of the current page. */
  ProjectPageService: "ms.vss-tfs-web.tfs-page-data-service",
} as const;

export interface ILocationService {
  /** The URL of the current organization or collection when called without arguments. */
  getServiceLocation(serviceInstanceType?: string): Promise<string>;
}

export interface IProjectPageService {
  getProject(): Promise<{ id: string; name: string } | undefined>;
}

/** Where a document lives: shared by the whole organization or collection ("Default"), or private to the signed-in user ("User"). */
export interface IDocumentOptions {
  scopeType?: string;
  scopeValue?: string;
  defaultValue?: unknown;
}

export interface IExtensionDataManager {
  getDocument(collectionName: string, id: string, documentOptions?: IDocumentOptions): Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  getDocuments(collectionName: string, documentOptions?: IDocumentOptions): Promise<any[]>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Creates the document; fails when one with the same id exists. */
  createDocument(collectionName: string, doc: unknown, documentOptions?: IDocumentOptions): Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Creates or replaces the document. */
  setDocument(collectionName: string, doc: unknown, documentOptions?: IDocumentOptions): Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** Replaces the document; fails when its __etag is no longer the stored one. */
  updateDocument(collectionName: string, doc: unknown, documentOptions?: IDocumentOptions): Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  deleteDocument(collectionName: string, id: string, documentOptions?: IDocumentOptions): Promise<void>;
}

export interface IExtensionDataService {
  getExtensionDataManager(extensionId: string, accessToken: string): Promise<IExtensionDataManager>;
}
