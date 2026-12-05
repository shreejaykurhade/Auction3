// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface Collectible {
    function transferFrom(address from, address to, uint256 id) external;
    function ownerOf(uint256 id) external view returns (address);
}

contract Auction3 {
    struct Lot {
        address seller;
        address collection;
        uint256 tokenId;
        uint64 end;
        uint64 hardEnd;
        uint128 reserve;
        uint128 increment;
        uint128 high;
        address leader;
        bool closed;
        string title;
        address sellerAgent;
        uint64 startsAt;
        uint64 duration;
        uint32 extensionWindow;
        bool awaitingStart;
        bool cancelled;
    }
    struct Mandate { uint128 cap; uint64 expiry; }
    uint256 public count;
    mapping(uint256 => Lot) private lots;
    mapping(uint256 => mapping(address => Mandate)) public mandates;
    event Listed(uint256 indexed id, address indexed seller);
    event BidAccepted(uint256 indexed id, address indexed bidder, uint128 amount);
    event Settled(uint256 indexed id, address indexed winner, uint128 displayedBid, uint256 paymentWei);
    event AuctionStarted(uint256 indexed id, uint64 end);
    event AuctionCancelled(uint256 indexed id);
    error InvalidLot();
    error InvalidBid();
    error OutsideMandate();

    function createLot(address collection, uint256 tokenId, string calldata title, uint64 duration, uint128 reserve, uint128 increment) external returns (uint256 id) {
        return _createLot(collection, tokenId, title, duration, reserve, increment, address(0), 20, 90);
    }

    function createManagedLot(address collection, uint256 tokenId, string calldata title, uint64 duration, uint128 reserve, uint128 increment, address agent, uint32 window, uint32 maxExtension) external returns (uint256) {
        return _createLot(collection, tokenId, title, duration, reserve, increment, agent, window, maxExtension);
    }

    function _createLot(address collection, uint256 tokenId, string calldata title, uint64 duration, uint128 reserve, uint128 increment, address agent, uint32 window, uint32 maxExtension) private returns (uint256 id) {
        if (collection.code.length == 0 || bytes(title).length == 0 || bytes(title).length > 100 || duration < 60 || duration > 30 days || increment == 0 || reserve == 0 || window > 300 || maxExtension > 3600 || maxExtension < window) revert InvalidLot();
        id = ++count;
        Lot storage lot = lots[id];
        lot.seller = msg.sender;
        lot.collection = collection;
        lot.tokenId = tokenId;
        lot.reserve = reserve;
        lot.increment = increment;
        lot.title = title;
        lot.sellerAgent = agent;
        lot.duration = duration;
        lot.extensionWindow = window;
        lot.awaitingStart = true;
        lot.hardEnd = maxExtension;
        Collectible(collection).transferFrom(msg.sender, address(this), tokenId);
        if (Collectible(collection).ownerOf(tokenId) != address(this)) revert InvalidLot();
        if (agent == address(0)) _start(lot, id);
        emit Listed(id, msg.sender);
    }

    function activateLot(uint256 id) external {
        Lot storage lot = lots[id];
        if (lot.closed || !lot.awaitingStart || (msg.sender != lot.seller && msg.sender != lot.sellerAgent)) revert InvalidLot();
        _start(lot, id);
    }

    function _start(Lot storage lot, uint256 id) private {
        lot.awaitingStart = false;
        lot.startsAt = uint64(block.timestamp);
        lot.end = lot.startsAt + lot.duration;
        lot.hardEnd += lot.end;
        emit AuctionStarted(id, lot.end);
    }

    function cancelLot(uint256 id) external {
        Lot storage lot = lots[id];
        if (lot.seller != msg.sender || lot.closed || lot.leader != address(0)) revert InvalidLot();
        lot.closed = true;
        lot.cancelled = true;
        Collectible(lot.collection).transferFrom(address(this), lot.seller, lot.tokenId);
        if (Collectible(lot.collection).ownerOf(lot.tokenId) != lot.seller) revert InvalidLot();
        emit AuctionCancelled(id);
    }

    function getLot(uint256 id) external view returns (Lot memory) { return lots[id]; }

    function setMandate(uint256 id, uint128 cap, uint64 expiry) external {
        mandates[id][msg.sender] = Mandate(cap, expiry);
    }

    function placeBid(uint256 id, uint128 amount) external {
        Mandate memory mandate = mandates[id][msg.sender];
        if (amount > mandate.cap || block.timestamp >= mandate.expiry) revert OutsideMandate();
        _bid(id, amount);
    }

    function bidManually(uint256 id, uint128 amount) external { _bid(id, amount); }

    function _bid(uint256 id, uint128 amount) private {
        Lot storage lot = lots[id];
        if (lot.closed || lot.awaitingStart || block.timestamp >= lot.end || msg.sender == lot.seller || msg.sender == lot.sellerAgent || msg.sender == lot.leader) revert InvalidBid();
        if (amount < (lot.high == 0 ? lot.reserve : uint256(lot.high) + lot.increment)) revert InvalidBid();
        lot.leader = msg.sender;
        lot.high = amount;
        if (lot.end - block.timestamp < lot.extensionWindow) {
            uint64 extension = uint64(block.timestamp + lot.extensionWindow);
            lot.end = extension < lot.hardEnd ? extension : lot.hardEnd;
        }
        emit BidAccepted(id, msg.sender, amount);
    }

    function settle(uint256 id) external {
        Lot storage lot = lots[id];
        if (lot.seller == address(0) || lot.closed || lot.awaitingStart || block.timestamp < lot.end) revert InvalidLot();
        lot.closed = true;
        address recipient = lot.leader == address(0) ? lot.seller : lot.leader;
        Collectible(lot.collection).transferFrom(address(this), recipient, lot.tokenId);
        if (Collectible(lot.collection).ownerOf(lot.tokenId) != recipient) revert InvalidLot();
        emit Settled(id, lot.leader, lot.high, 0);
    }
}
